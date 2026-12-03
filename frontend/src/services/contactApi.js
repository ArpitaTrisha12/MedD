import axios from 'axios'

const API_BASE_URL = (
  import.meta.env.VITE_API_URL || 'http://localhost:4000'
).replace(/\/+$/, '')

const contactClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
})

export const sendContactMessage = async (message) => {
  const { data } = await contactClient.post('/api/contact', message)
  return data
}
