import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { AuthUser, isAdmin } from '../../common/auth';
import { Shift, ShiftMember, ShiftStatus } from '../../database/entities';

/**
 * Ca đang mở tại điểm bán mà người dùng được phép giao dịch.
 * - Thành viên: phải thuộc ca đang mở tại điểm đó.
 * - Admin: được giao dịch ngoài ca (bán online...); nếu có ca đang mở thì vẫn gắn vào ca để đối soát.
 */
export async function resolveSellingShift(em: EntityManager, warehouseId: number, user: AuthUser) {
  const shift = await em.findOne(Shift, { where: { warehouseId, status: ShiftStatus.OPEN } });
  if (isAdmin(user)) return shift;
  if (!shift) throw new BadRequestException('Điểm bán này chưa mở ca trực');
  const isMember = await em.exists(ShiftMember, { where: { shiftId: shift.id, userId: user.id } });
  if (!isMember) {
    throw new ForbiddenException('Bạn chưa vào ca đang mở tại điểm bán này. Bấm "Vào ca" để bắt đầu.');
  }
  return shift;
}

/** Ca theo id mà người dùng được phép ghi nhận (quyên góp...) */
export async function resolveShiftById(em: EntityManager, shiftId: number | undefined, user: AuthUser) {
  if (!shiftId) {
    if (isAdmin(user)) return null;
    throw new BadRequestException('Vui lòng chọn ca trực');
  }
  const shift = await em.findOneBy(Shift, { id: shiftId });
  if (!shift) throw new BadRequestException('Ca trực không tồn tại');
  if (isAdmin(user)) return shift;
  if (shift.status !== ShiftStatus.OPEN) throw new ForbiddenException('Ca trực đã kết thúc');
  const isMember = await em.exists(ShiftMember, { where: { shiftId: shift.id, userId: user.id } });
  if (!isMember) throw new ForbiddenException('Bạn chưa vào ca trực này');
  return shift;
}
