import { lazy, Suspense, useEffect, type ReactNode } from 'react'
import { Link, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { Workspace } from '@/hooks/useData'
import { brand, mock } from '@/config'
import { useSession } from '@/stores/session'
import { can, home, type Module } from '@/constants/access'
import { navigation, paths } from './navigation'
import { DashboardLayout, EmployeeLayout, POSLayout } from '@/layouts/DashboardLayout'
const AccessSettings = lazy(() => import('@/features/settings/AccessSettings'))
const Stockroom = lazy(() => import('@/features/inventory/Stockroom'))
const Finance = lazy(() => import('@/features/accounting/Finance'))
const MasterData = lazy(() => import('@/features/products/MasterData'))
const Connected = lazy(() => import('@/features/auth/Connected'))
const Installer = lazy(() => import('@/features/settings/Installer'))
const Auth = lazy(() => import('@/features/auth/Auth'))
const Dashboard = lazy(() => import('@/features/dashboard/Dashboard'))
const Products = lazy(() => import('@/features/products/Products'))
const Categories = lazy(() => import('@/features/categories/Categories'))
const Branches = lazy(() => import('@/features/branches/Branches'))
const Inventory = lazy(() => import('@/features/inventory/Inventory'))
const Purchases = lazy(() => import('@/features/purchases/Purchases'))
const Partners = lazy(() => import('@/features/customers/Partners'))
const Register = lazy(() => import('@/features/pos/Register'))
const Sales = lazy(() => import('@/features/pos/Sales'))
const Terminal = lazy(() => import('@/features/pos/Terminal'))
const Billing = lazy(() => import('@/features/billing/Billing'))
const Accounting = lazy(() => import('@/features/accounting/Accounting'))
const Employees = lazy(() => import('@/features/employees/Employees'))
const Attendance = lazy(() => import('@/features/attendance/Attendance'))
const Settings = lazy(() => import('@/features/settings/Settings'))
const Reports = lazy(() => import('@/features/reports/Reports'))
const screens: Record<Module, ReactNode> = {
  dashboard: <Dashboard />,
  products: <Products />,
  categories: <Categories />,
  branches: <Branches />,
  warehouses: <Branches warehouse />,
  inventory: <Inventory />,
  purchases: <Purchases />,
  customers: <Partners />,
  suppliers: <Partners supplier />,
  pos: <Terminal />,
  billing: <Billing />,
  sales: <Billing history />,
  accounting: <Accounting />,
  employees: <Employees />,
  attendance: <Attendance />,
  me: <Attendance self />,
  settings: <Settings />,
  reports: <Reports />,
  profile: <Auth mode="change" />,
}
export function Guard({ page, children }: { page: Module; children: ReactNode }) {
  const user = useSession((s) => s.user)
  if (!user) return <Navigate to="/login" replace />
  if (!can(user, page)) return <Navigate to="/unauthorized" replace />
  return children
}
function Notice({ title }: { title: string }) {
  return (
    <main className="center-page stack">
      <h1>{title}</h1>
      {!mock && <p>This module is unavailable for this account or pending integration.</p>}
      <Link className="link" to="/">
        Return home
      </Link>
    </main>
  )
}
export default function Router() {
  const user = useSession((s) => s.user)
  const { pathname } = useLocation()
  const title = navigation[pathname.slice(1) as Module]?.[0]
  useEffect(() => {
    document.title = (title ?? (pathname === '/login' ? 'Sign in' : 'Workspace')) + ' · ' + brand.name
  }, [title, pathname])
  const redirect = <Navigate replace to={user ? home(user) : '/login'} />
  const Layout = user && can(user, 'me') ? EmployeeLayout : DashboardLayout
  return (
    <Suspense fallback={<div className="skeleton m-6" />}>
      <Routes>
        <Route path="/" element={redirect} />
        {!mock && <Route path="/setup" element={user ? redirect : <Installer />} />}
        <Route path="/login" element={user ? redirect : <Auth key="login" />} />
        <Route path="/forgot-password" element={<Auth key="forgot" mode="forgot" />} />
        <Route path="/reset-password" element={<Auth key="reset" mode="reset" />} />
        <Route path="/unauthorized" element={<Notice title="You don’t have access to this page" />} />
        {paths.map((page) => {
          const Frame = page === 'pos' ? POSLayout : Layout
          return (
            <Route
              key={page}
              path={'/' + page}
              element={
                <Guard page={page}>
                  {!mock ? (
                    <Connected>
                      {page === 'pos' ? (
                        <Register />
                      ) : page === 'sales' ? (
                        <Sales />
                      ) : page === 'products' ||
                        page === 'categories' ||
                        page === 'customers' ||
                        page === 'suppliers' ? (
                        <MasterData key={page} page={page} />
                      ) : page === 'inventory' || page === 'purchases' ? (
                        <Stockroom key={page} buying={page === 'purchases'} />
                      ) : page === 'billing' || page === 'accounting' ? (
                        <Finance key={page} billing={page === 'billing'} />
                      ) : page === 'settings' ? (
                        <AccessSettings />
                      ) : (
                        page === 'profile' && screens.profile
                      )}
                    </Connected>
                  ) : (
                    <Workspace>
                      <Frame page={page}>
                        <Suspense fallback={<div className="skeleton" />}>{screens[page]}</Suspense>
                      </Frame>
                    </Workspace>
                  )}
                </Guard>
              }
            />
          )
        })}
        <Route path="*" element={user ? <Notice title="Page not found" /> : redirect} />
      </Routes>
    </Suspense>
  )
}
