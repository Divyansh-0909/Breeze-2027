import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireBreezeAdmin } from "@/lib/auth";
import { checkOrigin, PaymentError } from "@/lib/payments/http";
import * as z from "zod";

const contactSchema = z.object({
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().email().max(254),
    phone: z.string().trim().min(10).max(24),
    message: z.string().trim().min(10).max(5000),
});

export async function POST(req: NextRequest) {
    try {
        checkOrigin(req);
        const body = await req.json();
        const validatedData = contactSchema.parse(body);

        await prisma.contactSubmission.create({
            data: {
                name: validatedData.name,
                email: validatedData.email,
                phone: validatedData.phone,
                message: validatedData.message,
            },
        });

        return NextResponse.json(
            { success: true, message: "Contact form submitted successfully" },
            { status: 200 }
        );
    } catch (error) {
        if (error instanceof PaymentError) {
            return NextResponse.json(
                { success: false, error: error.message },
                { status: error.status }
            );
        }

        console.error("Contact API Error:", error);

        if (error instanceof z.ZodError) {
            return NextResponse.json(
                { success: false, errors: error.errors },
                { status: 400 }
            );
        }

        return NextResponse.json(
            { success: false, error: "Failed to submit contact form" },
            { status: 500 }
        );
    }
}

export async function GET() {
    const adminCheck = await requireBreezeAdmin();
    if (adminCheck.authorized === false) return adminCheck.response;

    try {
        const submissions = await prisma.contactSubmission.findMany({
            orderBy: { created_at: "desc" },
        });

        return NextResponse.json(submissions);
    } catch (error) {
        console.error("Contact GET Error:", error);
        return NextResponse.json(
            { success: false, error: "Failed to fetch submissions" },
            { status: 500 }
        );
    }
}
