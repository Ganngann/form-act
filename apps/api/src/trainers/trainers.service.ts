import { Injectable, BadRequestException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { CreateTrainerDto } from "./dto/create-trainer.dto";
import { UpdateTrainerDto } from "./dto/update-trainer.dto";
import { AuthService } from "../auth/auth.service";
import * as crypto from "crypto";

@Injectable()
export class TrainersService {
  constructor(
    private prisma: PrismaService,
    private authService: AuthService,
  ) {}

  async findAll(skip: number = 0, take: number = 10, search?: string) {
    const where: Prisma.FormateurWhereInput = search
      ? {
          OR: [
            { firstName: { contains: search } },
            { lastName: { contains: search } },
            { email: { contains: search } },
          ],
        }
      : {};

    const [data, total] = await Promise.all([
      this.prisma.formateur.findMany({
        where,
        skip,
        take,
        include: {
          user: {
            select: {
              id: true,
              email: true,
              name: true,
              role: true,
            },
          },
        },
      }),
      this.prisma.formateur.count({ where }),
    ]);

    return { data, total };
  }

  async findOne(id: string) {
    const formateur = await this.prisma.formateur.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, email: true, name: true, role: true } },
        predilectionZones: true,
        expertiseZones: true,
        authorizedFormations: true,
      },
    });
    if (!formateur) throw new BadRequestException("Trainer not found");
    return formateur;
  }

  async create(data: CreateTrainerDto) {
    // 🛡️ Sentinel: Securely generate temporary password
    const tempPassword = crypto.randomBytes(16).toString("hex");
    const hashedPassword = await this.authService.hashPassword(tempPassword);

    const formateur = await this.prisma.$transaction(async (tx) => {
      const existingUser = await tx.user.findUnique({
        where: { email: data.email },
      });
      if (existingUser) {
        throw new BadRequestException("User with this email already exists");
      }

      const existingTrainer = await tx.formateur.findUnique({
        where: { email: data.email },
      });
      if (existingTrainer) {
        throw new BadRequestException("Trainer with this email already exists");
      }

      const user = await tx.user.create({
        data: {
          email: data.email,
          name: `${data.firstName} ${data.lastName}`,
          password: hashedPassword,
          role: "TRAINER",
        },
      });

      const trainerData: Prisma.FormateurCreateInput = {
        email: data.email,
        firstName: data.firstName,
        lastName: data.lastName,
        bio: data.bio,
        isActive: data.isActive ?? true,
        user: { connect: { id: user.id } },
      };

      if (data.predilectionZones && data.predilectionZones.length > 0) {
        trainerData.predilectionZones = {
          connect: data.predilectionZones.map((id) => ({ id })),
        };
      }

      if (data.expertiseZones && data.expertiseZones.length > 0) {
        // Filter out zones that are already in predilection
        const predIds = data.predilectionZones || [];
        const validExpIds = data.expertiseZones.filter(
          (id) => !predIds.includes(id),
        );

        if (validExpIds.length > 0) {
          trainerData.expertiseZones = {
            connect: validExpIds.map((id) => ({ id })),
          };
        }
      }

      const formateur = await tx.formateur.create({
        data: trainerData,
      });

      return formateur;
    });

    // Generate a password reset token so the new trainer can set their password
    await this.authService.forgotPassword(data.email);

    return formateur;
  }

  async update(id: string, data: UpdateTrainerDto) {
    return this.prisma.$transaction(async (tx) => {
      const trainer = await tx.formateur.findUnique({
        where: { id },
        include: { predilectionZones: true },
      });
      if (!trainer) throw new BadRequestException("Trainer not found");

      const updateData: Prisma.FormateurUpdateInput = {
        firstName: data.firstName,
        lastName: data.lastName,
        email: data.email,
        bio: data.bio,
        ...(data.isActive !== undefined && { isActive: data.isActive }),
        ...(data.defaultAvailableDays !== undefined && {
          defaultAvailableDays: data.defaultAvailableDays,
        }),
      };

      if (data.predilectionZones) {
        updateData.predilectionZones = {
          set: data.predilectionZones.map((id) => ({ id })),
        };
      }

      if (data.expertiseZones) {
        const predilectionIds = data.predilectionZones
          ? data.predilectionZones
          : trainer.predilectionZones.map((z) => z.id);

        const validExpertiseIds = data.expertiseZones.filter(
          (id) => !predilectionIds.includes(id),
        );
        updateData.expertiseZones = {
          set: validExpertiseIds.map((id) => ({ id })),
        };
      }

      const updatedTrainer = await tx.formateur.update({
        where: { id },
        data: updateData,
      });

      if (trainer.userId) {
        await tx.user.update({
          where: { id: trainer.userId },
          data: {
            email: data.email,
            name: `${data.firstName || trainer.firstName} ${data.lastName || trainer.lastName}`,
          },
        });
      }

      return updatedTrainer;
    });
  }

  async remove(id: string) {
    return this.prisma.$transaction(async (tx) => {
      const trainer = await tx.formateur.findUnique({ where: { id } });
      if (!trainer) throw new BadRequestException("Trainer not found");

      const sessionCount = await tx.session.count({ where: { trainerId: id } });
      if (sessionCount > 0) {
        throw new BadRequestException(
          "Cannot delete trainer with existing sessions",
        );
      }

      await tx.formateur.delete({ where: { id } });

      if (trainer.userId) {
        await tx.user.delete({ where: { id: trainer.userId } });
      }

      return { success: true };
    });
  }

  async getAvailability(trainerId: string, month?: string) {
    const where: Prisma.SessionWhereInput = {
      trainerId,
    };

    const unavailWhere: Prisma.TrainerUnavailabilityWhereInput = {
      trainerId,
    };

    const availWhere: Prisma.TrainerAvailabilityWhereInput = {
      trainerId,
    };

    if (month) {
      const [year, monthNum] = month.split("-").map(Number);
      if (!isNaN(year) && !isNaN(monthNum)) {
        const startDate = new Date(year, monthNum - 1, 1);
        // Get last day of the month by going to day 0 of next month
        const endDate = new Date(year, monthNum, 0, 23, 59, 59);
        where.date = {
          gte: startDate,
          lte: endDate,
        };
        unavailWhere.date = {
          gte: startDate,
          lte: endDate,
        };
        availWhere.date = {
          gte: startDate,
          lte: endDate,
        };
      }
    } else {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const defaultEndDate = new Date(today);
      defaultEndDate.setMonth(today.getMonth() + 3);
      defaultEndDate.setHours(23, 59, 59, 999);
      where.date = {
        gte: today,
        lte: defaultEndDate,
      };
      unavailWhere.date = {
        gte: today,
        lte: defaultEndDate,
      };
      availWhere.date = {
        gte: today,
        lte: defaultEndDate,
      };
    }

    const [sessions, unavailabilities, availabilities, trainer] =
      await Promise.all([
        this.prisma.session.findMany({
          where,
          select: {
            id: true,
            date: true,
            slot: true,
            status: true,
            formation: {
              select: {
                title: true,
                durationType: true,
              },
            },
          },
        }),
        this.prisma.trainerUnavailability.findMany({
          where: unavailWhere,
          select: {
            id: true,
            date: true,
            slot: true,
          },
        }),
        this.prisma.trainerAvailability.findMany({
          where: availWhere,
          select: {
            id: true,
            date: true,
            slot: true,
          },
        }),
        this.prisma.formateur.findUnique({
          where: { id: trainerId },
          select: { defaultAvailableDays: true },
        }),
      ]);

    return {
      sessions,
      unavailabilities,
      availabilities,
      defaultAvailableDays: trainer?.defaultAvailableDays || "[1,2,3,4,5]",
    };
  }

  async getMissions(trainerId: string) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return this.prisma.session.findMany({
      where: {
        trainerId,
        date: {
          gte: today,
        },
      },
      include: {
        formation: true,
        client: {
          include: {
            user: { select: { id: true, email: true, name: true, role: true } },
          },
        },
      },
      orderBy: {
        date: "asc",
      },
    });
  }

  async updateAvatar(id: string, avatarUrl: string) {
    return this.prisma.formateur.update({
      where: { id },
      data: { avatarUrl },
    });
  }

  async addUnavailability(
    trainerId: string,
    dateStr: string,
    slot: string,
    endDateStr?: string,
  ) {
    const startDate = new Date(dateStr);
    if (isNaN(startDate.getTime())) {
      throw new BadRequestException("Invalid start date format");
    }
    startDate.setHours(0, 0, 0, 0);

    let endDate = startDate;
    if (endDateStr) {
      endDate = new Date(endDateStr);
      if (isNaN(endDate.getTime())) {
        throw new BadRequestException("Invalid end date format");
      }
      endDate.setHours(0, 0, 0, 0);

      if (endDate < startDate) {
        throw new BadRequestException("End date must be after start date");
      }
    }

    const datesToBlock: Date[] = [];
    const currentDate = new Date(startDate);
    while (currentDate <= endDate) {
      datesToBlock.push(new Date(currentDate));
      currentDate.setDate(currentDate.getDate() + 1);
    }

    return this.prisma.$transaction(
      datesToBlock.map((date) =>
        this.prisma.trainerUnavailability.upsert({
          where: {
            trainerId_date_slot: {
              trainerId,
              date,
              slot,
            },
          },
          update: {},
          create: {
            trainerId,
            date,
            slot,
          },
        }),
      ),
    );
  }

  async removeUnavailability(id: string, trainerId: string) {
    const unavail = await this.prisma.trainerUnavailability.findUnique({
      where: { id },
    });

    if (!unavail) {
      throw new BadRequestException("Unavailability not found");
    }

    if (unavail.trainerId !== trainerId) {
      throw new BadRequestException(
        "Not authorized to remove this unavailability",
      );
    }

    return this.prisma.trainerUnavailability.delete({
      where: { id },
    });
  }

  async addExceptionalAvailability(
    trainerId: string,
    dateStr: string,
    slot: string,
  ) {
    const date = new Date(dateStr);
    if (isNaN(date.getTime())) {
      throw new BadRequestException("Invalid date format");
    }
    date.setHours(0, 0, 0, 0);

    return this.prisma.trainerAvailability.upsert({
      where: {
        trainerId_date_slot: {
          trainerId,
          date,
          slot,
        },
      },
      update: {},
      create: {
        trainerId,
        date,
        slot,
      },
    });
  }

  async removeExceptionalAvailability(id: string, trainerId: string) {
    const avail = await this.prisma.trainerAvailability.findUnique({
      where: { id },
    });

    if (!avail) {
      throw new BadRequestException("Availability not found");
    }

    if (avail.trainerId !== trainerId) {
      throw new BadRequestException(
        "Not authorized to remove this availability",
      );
    }

    return this.prisma.trainerAvailability.delete({
      where: { id },
    });
  }

  async ensureCalendarToken(id: string) {
    const trainer = await this.prisma.formateur.findUnique({
      where: { id },
      select: { calendarToken: true },
    });
    if (!trainer) throw new BadRequestException("Trainer not found");

    if (trainer.calendarToken) {
      return trainer.calendarToken;
    }

    const token = crypto.randomUUID();
    await this.prisma.formateur.update({
      where: { id },
      data: { calendarToken: token },
    });
    return token;
  }
}
