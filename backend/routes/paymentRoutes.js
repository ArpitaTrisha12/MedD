import { Router } from 'express'
import {
  completeDemoPayment,
  getAdminPayments,
  getMyPayment,
  getMyPayments,
  initiatePayment,
} from '../controllers/paymentController.js'
import { requireAuth, requireRole } from '../middleware/authMiddleware.js'

const router = Router()

router.post('/checkout', requireAuth, requireRole('Patient'), initiatePayment)
router.post('/:id/demo-result', requireAuth, requireRole('Patient'), completeDemoPayment)
router.get('/admin', requireAuth, requireRole('Admin'), getAdminPayments)
router.get('/mine', requireAuth, requireRole('Patient'), getMyPayments)
router.get('/:id', requireAuth, requireRole('Patient'), getMyPayment)

export default router
