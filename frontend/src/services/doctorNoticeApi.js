import axios from 'axios'

const API_BASE_URL = (
  import.meta.env.VITE_API_URL || 'http://localhost:4000'
).replace(/\/+$/, '')

const doctorNoticeClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
})

export const fetchDoctorNotices = async () => {
  const { data } = await doctorNoticeClient.get('/api/doctor-notices')
  return data
}

export const createDoctorNotice = async (notice) => {
  const { data } = await doctorNoticeClient.post('/api/doctor-notices', notice)
  return data
}

export const updateDoctorNotice = async (noticeId, notice) => {
  const { data } = await doctorNoticeClient.put(
    `/api/doctor-notices/${encodeURIComponent(noticeId)}`,
    notice,
  )
  return data
}

export const publishDoctorNotice = async (noticeId) => {
  const { data } = await doctorNoticeClient.patch(
    `/api/doctor-notices/${encodeURIComponent(noticeId)}/publish`,
  )
  return data
}

export const unpublishDoctorNotice = async (noticeId) => {
  const { data } = await doctorNoticeClient.patch(
    `/api/doctor-notices/${encodeURIComponent(noticeId)}/unpublish`,
  )
  return data
}

export const deleteDoctorNotice = async (noticeId) => {
  await doctorNoticeClient.delete(
    `/api/doctor-notices/${encodeURIComponent(noticeId)}`,
  )
}
