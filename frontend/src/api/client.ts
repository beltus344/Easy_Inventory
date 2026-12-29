import axios from 'axios'
import { env } from '@/config'
import { intercept } from './interceptors'
export const api = axios.create({
  baseURL: env.VITE_API_BASE_URL,
  timeout: 10000,
  withCredentials: true,
  xsrfCookieName: 'csrftoken',
  xsrfHeaderName: 'X-CSRFToken',
  withXSRFToken: true,
  headers: { Accept: 'application/json' },
})
intercept(api)
