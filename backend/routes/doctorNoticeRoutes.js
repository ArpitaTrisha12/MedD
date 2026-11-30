import { Router } from 'express'
import {
  createDoctorNotice,
  deleteDoctorNotice,
  listDoctorNotices,
  publishDoctorNotice,
  unpublishDoctorNotice,
  updateDoctorNotice,
} from '../controllers/doctorNoticeController.js'
import { requireAuth, requireRole } from '../middleware/authMiddleware.js'

const router = Router()
const requireAdmin = [requireAuth, requireRole('Admin')]

router.get('/', ...requireAdmin, listDoctorNotices)
router.post('/', ...requireAdmin, createDoctorNotice)
router.put('/:noticeId', ...requireAdmin, updateDoctorNotice)
router.patch('/:noticeId/publish', ...requireAdmin, publishDoctorNotice)
router.patch('/:noticeId/unpublish', ...requireAdmin, unpublishDoctorNotice)
router.delete('/:noticeId', ...requireAdmin, deleteDoctorNotice)

export default router
