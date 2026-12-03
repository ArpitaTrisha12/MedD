import { Router } from 'express'
import {
  createReview,
  deleteReview,
  getDoctorReviews,
  getReviews,
  getReviewRatings,
} from '../controllers/reviewController.js'
import { requireAuth, requireRole } from '../middleware/authMiddleware.js'

const router = Router()

router.get('/ratings', getReviewRatings)
router.get('/doctor/:doctorId', requireAuth, requireRole('Patient'), getDoctorReviews)
router.get('/', requireAuth, requireRole('Admin'), getReviews)
router.post('/', requireAuth, requireRole('Patient'), createReview)
router.delete('/:id', requireAuth, requireRole('Admin'), deleteReview)

export default router
