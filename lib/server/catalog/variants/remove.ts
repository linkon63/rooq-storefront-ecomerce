import "server-only";
import { prisma } from "@/lib/server/prisma";
import { notFound } from "@/lib/server/http-error";
import { ERROR_MESSAGES } from "@/lib/constants/error-messages";
import { SUCCESS_MESSAGES } from "@/lib/constants/success-messages";
import type { Tx } from "../selects";

/** Keeps one default among the product's variants still on sale. */
async function ensureDefault(tx: Tx, productId: string) {
  if (await tx.productVariant.count({ where: { productId, isDefault: true } })) return;
  const next = await tx.productVariant.findFirst({ where: { productId, isActive: true }, orderBy: { position: "asc" }, select: { id: true } });
  if (next) await tx.productVariant.update({ where: { id: next.id }, data: { isDefault: true } });
}

/**
 * Hard delete when no order, return, wholesale request or review points at the
 * variant (its manual stock entries go with it); otherwise archive it
 * (isActive=false) so that history stays intact. Cart lines are removed either way.
 */
export async function removeVariant(id: string) {
  const variant = await prisma.productVariant.findUnique({
    where: { id },
    select: {
      productId: true,
      _count: {
        select: {
          orderItems: true,
          wholesaleItems: true,
          exchangeRequests: true,
          reviews: true,
          stockMovements: { where: { OR: [{ orderId: { not: null } }, { returnRequestId: { not: null } }] } },
        },
      },
    },
  });
  if (!variant) throw notFound(ERROR_MESSAGES.variant.notFound(id));
  const hasHistory = Object.values(variant._count).some((count) => count > 0);

  await prisma.$transaction(async (tx) => {
    await tx.cartItem.deleteMany({ where: { variantId: id } });
    if (hasHistory) {
      await tx.productVariant.update({ where: { id }, data: { isActive: false, isDefault: false } });
    } else {
      await tx.stockMovement.deleteMany({ where: { variantId: id } });
      await tx.productVariant.delete({ where: { id } });
    }
    await ensureDefault(tx, variant.productId);
  });
  return hasHistory
    ? { archived: true, message: SUCCESS_MESSAGES.catalog.variantArchived }
    : { archived: false, message: SUCCESS_MESSAGES.common.deleted("Variant") };
}
