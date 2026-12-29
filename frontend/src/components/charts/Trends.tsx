import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Legend,
  BarChart,
  Bar,
} from 'recharts'
import { type Row, total, sumsBy } from '@/types/domain'
import { money, dateLabel } from '@/utils/format'
const tooltip = (
  <Tooltip
    contentStyle={{ background: 'var(--card)', borderColor: 'var(--line)', borderRadius: 8 }}
    formatter={(v) => money(Number(v))}
  />
)
export function Trends({ sales, bills, payments }: { sales: Row[]; bills: Row[]; payments: Row[] }) {
  const salesByDate = sumsBy(sales, 'date'),
    billsByDate = sumsBy(bills, 'date')
  const points = [...new Set([...sales, ...bills].map((r) => r.date))].sort().map((date) => ({
    date: dateLabel(date).slice(0, 6),
    Sales: salesByDate.get(date) || 0,
    Purchases: billsByDate.get(date) || 0,
  }))
  const methods = [...new Set(payments.map((p) => p.method))].map((method) => ({
    method,
    Collected: total(payments.filter((p) => p.method === method)),
  }))
  return (
    <div className="charts">
      <section className="panel">
        <h2>Sales & purchases</h2>
        <div className="chart">
          {!points.length ? (
            <p>No transactions in this period</p>
          ) : (
            <ResponsiveContainer>
              <AreaChart data={points}>
                <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="4 4" />
                <XAxis
                  tick={{ fill: 'var(--muted)' }}
                  dataKey="date"
                  minTickGap={30}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  tick={{ fill: 'var(--muted)' }}
                  width={55}
                  tickFormatter={(v) => '₹' + v / 100000 + 'k'}
                  axisLine={false}
                  tickLine={false}
                />
                {tooltip}
                <Legend iconType="circle" />
                {['Sales', 'Purchases'].map((name, i) => (
                  <Area
                    key={name}
                    type="monotone"
                    dataKey={name}
                    stroke={i ? '#7797de' : '#0a9c87'}
                    fill={i ? '#7797de' : '#0a9c87'}
                    strokeWidth={2.3}
                    fillOpacity={0.1}
                    isAnimationActive={false}
                  />
                ))}
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>
      <section className="panel">
        <h2>Payment methods</h2>
        <div className="row wrap mt-2">
          {methods.map((m) => (
            <small key={m.method}>
              {m.method} · {money(m.Collected)}
            </small>
          ))}
        </div>
        <div className="chart">
          {methods.length ? (
            <ResponsiveContainer>
              <BarChart data={methods}>
                <XAxis
                  tick={{ fill: 'var(--muted)' }}
                  dataKey="method"
                  axisLine={false}
                  tickLine={false}
                />
                {tooltip}
                <Bar
                  dataKey="Collected"
                  fill="#149785"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={46}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <p>No collections in this period</p>
          )}
        </div>
      </section>
    </div>
  )
}
