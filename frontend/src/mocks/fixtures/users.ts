import { roles, type User } from '@/constants/access'
export const accounts: User[] = roles.map((role, i) => ({
  id: 'u' + i,
  name: [
    'Aditi Sharma',
    'Karan Shah',
    'Tanvi Das',
    'Vikram Rao',
    'Priya Nair',
    'Ishaan Patel',
    'Meera Gupta',
    'Arjun Sen',
  ][i],
  email:
    ['admin', 'owner', 'business', 'manager', 'accounts', 'inventory', 'cashier', 'employee'][i] +
    '@easy.test',
  role,
}))
export const demoPassword = 'Inventory@123'
