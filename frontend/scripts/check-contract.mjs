import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { createServer } from 'vite'
// Optional acceptance toolchain installed outside the application.
if (!process.argv[2]) throw Error('Pass the validator prefix described in INTEGRATION_PLAN.md.')
const external = createRequire(resolve(process.argv[2], 'package.json'))
const SwaggerParser = external('@apidevtools/swagger-parser')
const Ajv = external('ajv')
const spec = await SwaggerParser.validate('../docs/backend-handoff/API_SPECIFICATION.yaml')
const ajv = new Ajv({ strict: false, validateFormats: false })
const vite = await createServer({
  appType: 'custom',
  server: { middlewareMode: true, ws: false, hmr: false, watch: null },
})
try {
  const load = (path) => vite.ssrLoadModule('/src/' + path + '.ts')
  const { authPath, workspacePath, syncPath } = await load('api/endpoints')
  const { seed } = await load('mocks/fixtures/workspace')
  const { accounts } = await load('mocks/fixtures/users')
  const { resources } = await load('types/domain')
  const { buildSale } = await load('features/sales/transactions')
  const { emptyCart } = await load('features/taxation/calculation')
  const { workspace, sessionUser } = await load('api/contracts')
  const operation = (path, method = 'post') => {
    const op = spec.paths['/v1/' + path]?.[method]
    assert.equal(op?.['x-status'], 'MSW client', method + ' ' + path)
    return op
  }
  let samples = 0
  function check(schema, value) {
    const validate = ajv.compile(schema)
    if (!validate(value))
      throw Error(
        'Contract mismatch ' + validate.errors[0].instancePath + ' ' + validate.errors[0].keyword,
      )
    samples++
  }
  const request = (op, input) => check(op.requestBody.content['application/json'].schema, input)
  const response = (op, value) => check(op.responses[200].content['application/json'].schema, value)
  const d = workspace(seed())
  for (const user of accounts) response(operation(authPath('session'), 'get'), sessionUser(user))
  for (const action of ['login', 'logout', 'forgot', 'reset', 'change']) {
    const op = operation(authPath(action))
    request(
      op,
      action === 'logout'
        ? {}
        : { email: accounts[0].email, password: 'example', token: '', old: '', remember: false },
    )
    response(op, action === 'login' ? accounts[0] : { ok: true })
  }
  assert.deepEqual(spec.components.schemas.Workspace.required.slice(1).sort(), [...resources].sort())
  response(operation(workspacePath, 'get'), d)
  const write = operation(workspacePath)
  request(write, {
    revision: d.revision,
    changes: [{ resource: 'products', row: d.products[0] }],
    action: 'Test edit',
  })
  response(write, { ...d, revision: d.revision + 1 })
  const order = buildSale(
    d,
    { ...emptyCart(), items: [{ product: 'p0', qty: 1 }] },
    'u0',
    'b1',
    'test',
    'Split · Cash + UPI',
    '2.45',
  )
  const sync = operation(syncPath)
  assert(sync.parameters.some((p) => p.name === 'Idempotency-Key' && p.required && p.in === 'header'))
  const id = order.sale.id
  request(sync, {
    ...order,
    id,
    installation: 'business',
    terminal: order.sale.terminal,
    branch: 'b1',
    warehouse: '',
    shift: 'test',
  })
  response(sync, {
    accepted: id,
    workspace: { ...d, sales: [order.sale, ...d.sales], payments: [...order.payments, ...d.payments] },
  })
  console.log(
    'Validated',
    spec.openapi,
    Object.keys(spec.paths).length,
    'paths',
    Object.values(spec.paths).flatMap(Object.keys).length,
    'operations',
    samples,
    'v1 examples',
    resources.length,
    'collections',
  )
} finally {
  await vite.close()
}
