import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn, PrimaryGeneratedColumn } from 'typeorm';
import { RoundStatus, SwapStatus, Zone } from './enums';
import { ShiftSchedule } from './shift.entity';
import { User } from './user.entity';

/** Đợt báo lịch rảnh (thường mở thứ 7 cho tuần sau) */
@Entity('availability_rounds')
export class AvailabilityRound {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 120 })
  title: string;

  /** Các ngày có sự kiện trong đợt, YYYY-MM-DD */
  @Column({ type: 'date', array: true })
  dates: string[];

  /** Hạn chót báo lịch rảnh */
  @Column({ type: 'timestamptz' })
  deadline: Date;

  /** null = mọi khu vực */
  @Column({ type: 'varchar', length: 10, nullable: true })
  zone: Zone | null;

  @Column({ type: 'varchar', length: 10, default: RoundStatus.OPEN })
  status: RoundStatus;

  @Column({ name: 'published_at', type: 'timestamptz', nullable: true })
  publishedAt: Date | null;

  @Column({ name: 'created_by_id', type: 'int' })
  createdById: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}

/** 1 ô "rảnh" = 1 dòng */
@Entity('availability_entries')
@Index(['roundId', 'date', 'slot'])
export class AvailabilityEntry {
  @PrimaryColumn({ name: 'round_id', type: 'int' })
  roundId: number;

  @PrimaryColumn({ name: 'user_id', type: 'int' })
  userId: number;

  @PrimaryColumn({ type: 'date' })
  date: string;

  @PrimaryColumn({ type: 'varchar', length: 10 })
  slot: string;

  @ManyToOne(() => AvailabilityRound, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'round_id' })
  round: AvailabilityRound;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;
}

/** Ai đã gửi lịch rảnh (kể cả gửi "không rảnh ca nào") */
@Entity('availability_submissions')
export class AvailabilitySubmission {
  @PrimaryColumn({ name: 'round_id', type: 'int' })
  roundId: number;

  @PrimaryColumn({ name: 'user_id', type: 'int' })
  userId: number;

  @Column({ type: 'varchar', length: 300, nullable: true })
  note: string | null;

  @Column({ name: 'submitted_at', type: 'timestamptz', default: () => 'now()' })
  submittedAt: Date;

  @ManyToOne(() => AvailabilityRound, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'round_id' })
  round: AvailabilityRound;
}

/** Thông báo trong app (chuông) */
@Entity('notifications')
@Index(['userId', 'createdAt'])
export class Notification {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'user_id', type: 'int' })
  userId: number;

  @Column({ type: 'varchar', length: 30 })
  type: string;

  @Column({ type: 'varchar', length: 160 })
  title: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  body: string | null;

  /** Đường dẫn trong app khi bấm vào */
  @Column({ type: 'varchar', length: 200, nullable: true })
  link: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @Column({ name: 'read_at', type: 'timestamptz', nullable: true })
  readAt: Date | null;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;
}

/** Yêu cầu đổi ca: A nhờ B (hoặc ai cũng được) nhận ca của mình */
@Entity('shift_swap_requests')
@Index(['status', 'scheduleId'])
export class ShiftSwapRequest {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'schedule_id', type: 'int' })
  scheduleId: number;

  @Column({ name: 'from_user_id', type: 'int' })
  fromUserId: number;

  /** null = nhờ ai rảnh nhận cũng được */
  @Column({ name: 'to_user_id', type: 'int', nullable: true })
  toUserId: number | null;

  @Column({ type: 'varchar', length: 10, default: SwapStatus.PENDING })
  status: SwapStatus;

  @Column({ type: 'varchar', length: 300, nullable: true })
  note: string | null;

  @Column({ name: 'accepted_by_id', type: 'int', nullable: true })
  acceptedById: number | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @Column({ name: 'responded_at', type: 'timestamptz', nullable: true })
  respondedAt: Date | null;

  @ManyToOne(() => ShiftSchedule, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'schedule_id' })
  schedule: ShiftSchedule;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'from_user_id' })
  fromUser: User;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'to_user_id' })
  toUser: User | null;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'accepted_by_id' })
  acceptedBy: User | null;
}
