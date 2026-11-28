import { Product, Stock, Warehouse } from './catalog.entity';
import {
  StockMovement,
  StockReceipt,
  StockReceiptItem,
  StockTransfer,
  StockTransferItem,
} from './inventory.entity';
import { Donation, Order, OrderItem, PaymentBill, PaymentTransaction, Setting } from './sales.entity';
import { Shift, ShiftMember, ShiftSchedule, ShiftScheduleMember, ShiftStockCheck } from './shift.entity';
import { User } from './user.entity';
import { AvailabilityEntry, AvailabilityRound, AvailabilitySubmission, Notification, ShiftSwapRequest } from './roster.entity';

export * from './enums';
export * from './user.entity';
export * from './catalog.entity';
export * from './inventory.entity';
export * from './shift.entity';
export * from './sales.entity';
export * from './roster.entity';

export const ENTITIES = [
  User,
  Warehouse,
  Product,
  Stock,
  StockMovement,
  StockReceipt,
  StockReceiptItem,
  StockTransfer,
  StockTransferItem,
  Shift,
  ShiftMember,
  ShiftStockCheck,
  ShiftSchedule,
  ShiftScheduleMember,
  Order,
  OrderItem,
  PaymentTransaction,
  Donation,
  PaymentBill,
  Setting,
  AvailabilityRound,
  AvailabilityEntry,
  AvailabilitySubmission,
  Notification,
  ShiftSwapRequest,
];
