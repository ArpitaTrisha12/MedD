import axios from 'axios'

const API_BASE_URL = (
  import.meta.env.VITE_API_URL || 'http://localhost:4000'
).replace(/\/+$/, '')

const reviewClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
})

export const fetchReviews = async (signal) => {
  const { data } = await reviewClient.get('/api/reviews', { signal })
  return data
}

export const fetchReviewRatings = async (signal) => {
  const { data } = await reviewClient.get('/api/reviews/ratings', { signal })
  if (!Array.isArray(data)) {
    throw new Error('The review ratings API returned an invalid response.')
  }
  return data
}

export const fetchDoctorReviews = async (doctorId, signal) => {
  const { data } = await reviewClient.get(
    `/api/reviews/doctor/${encodeURIComponent(doctorId)}`,
    { signal },
  )
  if (!Array.isArray(data)) {
    throw new Error('The doctor reviews API returned an invalid response.')
  }
  return data
}

export const createReview = async (review) => {
  const { data } = await reviewClient.post('/api/reviews', review)
  return data
}

export const deleteReview = async (reviewId) => {
  await reviewClient.delete(`/api/reviews/${encodeURIComponent(reviewId)}`)
}
