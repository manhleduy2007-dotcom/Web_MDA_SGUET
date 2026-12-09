import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { Role, Zone } from './enums';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 50, unique: true })
  username: string;

  @Column({ name: 'full_name', type: 'varchar', length: 120 })
  fullName: string;

  @Column({ type: 'varchar', length: 20, nullable: true })
  phone: string | null;

  @Column({ name: 'password_hash', type: 'varchar', length: 100, select: false })
  passwordHash: string;

  @Column({ type: 'enum', enum: Role, default: Role.MEMBER })
  role: Role;

  /** Ban trong CLB, VD "Ban Truyền thông" */
  @Column({ type: 'varchar', length: 60, nullable: true })
  department: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  email: string | null;

  /** Thế hệ: "S13", "S14", "S15"... */
  @Column({ type: 'varchar', length: 10, nullable: true })
  cohort: string | null;

  /** Khu vực trực. null = trực được mọi nơi */
  @Column({ type: 'varchar', length: 10, nullable: true })
  zone: Zone | null;

  @Column({ name: 'is_active', default: true })
  isActive: boolean;

  /** Tự đăng ký, đang chờ admin duyệt (khi đó isActive = false) */
  @Column({ default: false })
  pending: boolean;

  /** Tăng khi đổi mật khẩu / khoá tài khoản để vô hiệu hoá các JWT cũ */
  @Column({ name: 'token_version', type: 'int', default: 0, select: false })
  tokenVersion: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
