export const authPath = (action: 'login' | 'logout' | 'session' | 'forgot' | 'reset' | 'change') =>
  'auth/' + action + '/'
export const workspacePath = 'workspace/'
export const syncPath = 'sync/'
