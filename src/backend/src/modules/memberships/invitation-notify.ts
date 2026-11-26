import type { Prisma } from "@prisma/client";

/** Tài khoản vừa tạo: báo các lời mời đang chờ gửi tới email của họ. */
export async function notifyPendingInvitations(
  tx: Prisma.TransactionClient,
  user: { id: string; email: string },
) {
  const invitations = await tx.invitation.findMany({
    where: {
      email: user.email.toLowerCase(),
      status: "PENDING",
      expiresAt: { gt: new Date() },
    },
    include: {
      tree: { select: { name: true } },
      createdBy: { select: { name: true } },
    },
  });
  if (!invitations.length) return;
  await tx.notification.createMany({
    data: invitations.map((invitation) => ({
      userId: user.id,
      type: "FAMILY_TREE_INVITATION",
      sourceType: "FAMILY_TREE",
      sourceName: invitation.tree.name,
      title: `Lời mời tham gia gia phả ${invitation.tree.name}`,
      message: `${invitation.createdBy.name} mời bạn tham gia gia phả. Mở để chấp nhận hoặc từ chối.`,
      actionUrl: `/invitations/${invitation.id}`,
    })),
  });
}
