import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

async function approveAdmin() {
    await prisma.user.updateMany({
        where: { email: 'adm@gmail.com' },
        data: { status: 'APPROVED', role: 'ADMIN' }
    });
    console.log('Successfully approved adm@gmail.com');
}

approveAdmin()
    .catch(console.error)
    .finally(() => prisma.$disconnect());
