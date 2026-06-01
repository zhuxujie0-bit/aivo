// Order management: create, read, and mark orders as paid
import { promises as fs } from "fs";
import path from "path";
import { randomUUID } from "crypto";

const ORDERS_PATH = path.join(process.cwd(), "src/lib/orders.json");

export interface Order {
  orderId: string;
  planId: string;
  amount: number;
  method: string;
  status: "pending" | "paid" | "cancelled";
  createdAt: string;
  paidAt?: string;
}

async function readOrders(): Promise<Record<string, Order>> {
  try {
    const raw = await fs.readFile(ORDERS_PATH, "utf-8");
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

async function writeOrders(orders: Record<string, Order>): Promise<void> {
  await fs.writeFile(ORDERS_PATH, JSON.stringify(orders, null, 2), "utf-8");
}

export async function createOrder(planId: string, amount: number, method: string): Promise<Order> {
  const orders = await readOrders();
  const order: Order = {
    orderId: `SZY-${Date.now()}-${randomUUID().slice(0, 6).toUpperCase()}`,
    planId,
    amount,
    method,
    status: "pending",
    createdAt: new Date().toISOString(),
  };
  orders[order.orderId] = order;
  await writeOrders(orders);
  return order;
}

export async function getOrder(orderId: string): Promise<Order | null> {
  const orders = await readOrders();
  return orders[orderId] ?? null;
}

// For manual fulfillment: mark an order as paid
export async function markOrderPaid(orderId: string): Promise<Order | null> {
  const orders = await readOrders();
  const order = orders[orderId];
  if (!order) return null;
  order.status = "paid";
  order.paidAt = new Date().toISOString();
  await writeOrders(orders);
  return order;
}
