import { isAxiosError, type AxiosInstance } from 'axios'
export function intercept(client: AxiosInstance) {
  client.interceptors.response.use(
    (response) => {
      if (typeof response.data === 'string' && response.data.includes('<!'))
        throw Error('API unavailable. Check the configured Django endpoint.')
      return response
    },
    (error) => {
      if (
        isAxiosError(error) &&
        error.response?.status === 401 &&
        !error.config?.url?.startsWith('auth/')
      )
        window.dispatchEvent(new Event('session-expired'))
      return Promise.reject(error)
    },
  )
}
export function message(e: unknown): string {
  if (e instanceof Error && /quota|storage full/i.test(e.name + ' ' + e.message))
    return 'Storage is full. Keep this profile, free space elsewhere and retry. Do not clear site data.'
  if (isAxiosError(e)) {
    const fields = e.response?.data?.fields
    if (fields && typeof fields === 'object')
      return Object.entries(fields)
        .map(([k, v]) => k + ' · ' + String(v))
        .join(' · ')
    return (
      e.response?.data?.detail ??
      (e.response
        ? 'Request failed (' + e.response.status + ').'
        : 'Cannot reach the server. Check your connection.')
    )
  }
  return e instanceof Error ? e.message : 'Unexpected error. Please try again.'
}
