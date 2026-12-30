export const roles = [
  'Super Admin',
  'Business Owner',
  'Business Admin',
  'Manager',
  'Accountant',
  'Inventory Manager',
  'Cashier',
  'Employee',
] as const
export type Role = (typeof roles)[number]
export const modules = [
  'dashboard',
  'products',
  'categories',
  'inventory',
  'warehouses',
  'branches',
  'purchases',
  'suppliers',
  'customers',
  'pos',
  'billing',
  'sales',
  'accounting',
  'employees',
  'attendance',
  'reports',
  'settings',
  'me',
  'profile',
] as const
export type Module = (typeof modules)[number]
export type Permission = Module | 'override' | `write:${Module}`
export type User = {
  id: string
  name: string
  role: Role
  email: string
  permissions?: Permission[]
  actions?: string[]
}
function grants(read: Module[], write: Module[], override = false): Permission[] {
  return [
    ...new Set<Permission>([
      'profile',
      ...read,
      ...write,
      ...write.map((x) => ('write:' + x) as Permission),
      ...(override ? ['override' as const] : []),
    ]),
  ]
}
const stock: Module[] = ['products', 'categories', 'inventory', 'warehouses', 'branches']
const buying: Module[] = ['suppliers', 'purchases']
const sales: Module[] = ['customers', 'billing', 'sales']
const full = grants(
  [],
  modules.filter((m) => m !== 'me'),
  true,
)
export const matrix: Record<Role, Permission[]> = {
  'Super Admin': full,
  'Business Owner': full,
  'Business Admin': full,
  Manager: grants(
    ['dashboard', 'accounting', 'reports'],
    [...stock, ...buying, ...sales, 'pos', 'employees', 'attendance'],
    true,
  ),
  Accountant: grants(['dashboard', 'reports', ...stock], [...buying, ...sales, 'accounting']),
  'Inventory Manager': grants(['dashboard', 'reports'], [...stock, ...buying]),
  Cashier: grants(['dashboard', 'products'], [...sales, 'pos']),
  Employee: grants([], ['me']),
}
export const can = (u: User, p: Permission) => (u.permissions ?? matrix[u.role]).includes(p)
export const home = (u: User) => (can(u, 'me') ? '/me' : '/dashboard')
