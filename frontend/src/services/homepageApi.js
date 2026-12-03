import axios from 'axios'

const API_BASE_URL = (
  import.meta.env.VITE_API_URL || 'http://localhost:4000'
).replace(/\/+$/, '')

const homepageClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
})

export const fetchHomepageStats = async (signal) => {
  const { data } = await homepageClient.get('/api/dashboard/stats', { signal })
  const statisticKeys = [
    'doctors',
    'patients',
    'users',
    'completedAppointments',
  ]

  if (
    !data ||
    statisticKeys.some((key) => !Number.isSafeInteger(data[key]) || data[key] < 0)
  ) {
    throw new Error('The homepage statistics API returned invalid counts.')
  }

  return data
}
