/**
 * Subscription channels are namespaced per tenant, so an event published for one
 * shop can never be delivered to a dashboard connected to another.
 */
export const channels = {
  orderCreated: (tenantId: string) => `order.created:${tenantId}`,
  orderUpdated: (tenantId: string) => `order.updated:${tenantId}`,
  stockChanged: (tenantId: string) => `stock.changed:${tenantId}`,
};
