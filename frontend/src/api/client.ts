import axios from 'axios'
import { env, mock } from '@/config'
import { intercept } from './interceptors'
if (
  !mock &&
  typeof location !== 'undefined' &&
  new URL(env.VITE_API_BASE_URL, location.origin).origin !== location.origin
)
  throw Error('The API must share the application origin.')
const options = {
  timeout: 10000,
  withCredentials: true,
  xsrfCookieName: 'csrftoken',
  xsrfHeaderName: 'X-CSRFToken',
  withXSRFToken: true,
  headers: { Accept: 'application/json' },
}
export const api = axios.create({ ...options, baseURL: mock ? env.VITE_API_BASE_URL : '/api/v1/' })
export const foundation = axios.create({ ...options, baseURL: '/api/v2/' })
intercept(api)
intercept(foundation)
