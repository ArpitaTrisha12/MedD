import axios from 'axios'

const API_BASE_URL = (
  import.meta.env.VITE_API_URL || 'http://localhost:4000'
).replace(/\/+$/, '')

const dashboardClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
})

export const fetchDashboard = async (signal) => {
  const { data } = await dashboardClient.get('/api/dashboard', { signal })
  return data
}

export const fetchDoctorPatientRecord = async (patientId, signal) => {
  const { data } = await dashboardClient.get(
    `/api/dashboard/patients/${encodeURIComponent(patientId)}`,
    { signal },
  )
  return data
}
