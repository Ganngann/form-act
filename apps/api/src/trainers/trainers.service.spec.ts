import { Test, TestingModule } from "@nestjs/testing";
import { TrainersService } from "./trainers.service";
import { PrismaService } from "../prisma/prisma.service";
import { AuthService } from "../auth/auth.service";
import { BadRequestException } from "@nestjs/common";

describe("TrainersService", () => {
  let service: TrainersService;

  const mockPrismaService = {
    formateur: {
      findMany: jest.fn(),
      count: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    user: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    session: {
      findMany: jest.fn(),
      count: jest.fn(),
    },
    trainerUnavailability: {
      findMany: jest.fn().mockResolvedValue([]),
      upsert: jest.fn(),
      delete: jest.fn(),
      findUnique: jest.fn(),
    },
    trainerAvailability: {
      findMany: jest.fn().mockResolvedValue([]),
      upsert: jest.fn(),
      delete: jest.fn(),
      findUnique: jest.fn(),
    },
    $transaction: jest.fn((cb) => cb(mockPrismaService)),
  };

  const mockAuthService = {
    hashPassword: jest.fn().mockResolvedValue("hashed"),
    forgotPassword: jest.fn().mockResolvedValue(undefined),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TrainersService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: AuthService, useValue: mockAuthService },
      ],
    }).compile();

    service = module.get<TrainersService>(TrainersService);
  });

  it("should be defined", () => {
    expect(service).toBeDefined();
  });

  describe("findAll", () => {
    it("should return data and total with search", async () => {
      mockPrismaService.formateur.findMany.mockResolvedValue([]);
      mockPrismaService.formateur.count.mockResolvedValue(0);
      const result = await service.findAll(0, 10, "test");
      expect(result).toEqual({ data: [], total: 0 });
    });

    it("should return data and total without search", async () => {
      mockPrismaService.formateur.findMany.mockResolvedValue([]);
      mockPrismaService.formateur.count.mockResolvedValue(0);
      const result = await service.findAll(0, 10);
      expect(result).toEqual({ data: [], total: 0 });
    });
  });

  describe("findOne", () => {
    it("should return a trainer", async () => {
      const trainer = { id: "1" };
      mockPrismaService.formateur.findUnique.mockResolvedValue(trainer);
      expect(await service.findOne("1")).toEqual(trainer);
    });

    it("should throw if not found", async () => {
      mockPrismaService.formateur.findUnique.mockResolvedValue(null);
      await expect(service.findOne("1")).rejects.toThrow(BadRequestException);
    });
  });

  describe("create", () => {
    it("should create trainer and user", async () => {
      mockPrismaService.user.findUnique.mockResolvedValue(null);
      mockPrismaService.formateur.findUnique.mockResolvedValue(null);
      mockPrismaService.user.create.mockResolvedValue({ id: "u1" });
      mockPrismaService.formateur.create.mockResolvedValue({ id: "t1" });

      await service.create({ firstName: "A", lastName: "B", email: "a@b.com" });
      expect(mockPrismaService.user.create).toHaveBeenCalled();
      expect(mockPrismaService.formateur.create).toHaveBeenCalled();
    });

    it("should throw if user exists", async () => {
      mockPrismaService.user.findUnique.mockResolvedValue({ id: "u1" });
      await expect(
        service.create({ firstName: "A", lastName: "B", email: "a@b.com" }),
      ).rejects.toThrow(BadRequestException);
    });

    it("should throw if trainer exists", async () => {
      mockPrismaService.user.findUnique.mockResolvedValue(null);
      mockPrismaService.formateur.findUnique.mockResolvedValue({ id: "t1" });
      await expect(
        service.create({ firstName: "A", lastName: "B", email: "a@b.com" }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe("update", () => {
    it("should update trainer without zones", async () => {
      mockPrismaService.formateur.findUnique.mockResolvedValue({
        id: "t1",
        predilectionZones: [],
      });
      mockPrismaService.formateur.update.mockResolvedValue({ id: "t1" });
      // Call update with NO zones to trigger skipped if blocks
      await service.update("t1", { firstName: "B" });
      expect(mockPrismaService.formateur.update).toHaveBeenCalled();
    });

    it("should update zones", async () => {
      mockPrismaService.formateur.findUnique.mockResolvedValue({
        id: "t1",
        predilectionZones: [{ id: "z1" }],
      });
      await service.update("t1", {
        predilectionZones: ["z2"],
        expertiseZones: ["z3"],
      });
      expect(mockPrismaService.formateur.update).toHaveBeenCalled();
    });

    it("should throw if not found", async () => {
      mockPrismaService.formateur.findUnique.mockResolvedValue(null);
      await expect(service.update("t1", {})).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe("remove", () => {
    it("should remove trainer", async () => {
      mockPrismaService.formateur.findUnique.mockResolvedValue({
        id: "t1",
        userId: "u1",
      });
      mockPrismaService.session.count.mockResolvedValue(0);
      await service.remove("t1");
      expect(mockPrismaService.formateur.delete).toHaveBeenCalled();
      expect(mockPrismaService.user.delete).toHaveBeenCalled();
    });

    it("should throw if sessions exist", async () => {
      mockPrismaService.formateur.findUnique.mockResolvedValue({ id: "t1" });
      mockPrismaService.session.count.mockResolvedValue(1);
      await expect(service.remove("t1")).rejects.toThrow(BadRequestException);
    });
  });

  describe("getAvailability", () => {
    it("should query range if month provided", async () => {
      await service.getAvailability("t1", "2023-01");
      expect(mockPrismaService.session.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            date: expect.any(Object),
          }),
        }),
      );
    });

    it("should query today onwards if no month", async () => {
      await service.getAvailability("t1");
      expect(mockPrismaService.session.findMany).toHaveBeenCalled();
    });

    it("should handle invalid month string gracefully", async () => {
      await service.getAvailability("t1", "invalid-month");
      expect(mockPrismaService.session.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { trainerId: "t1" }, // No date key or default logic dependent on impl
        }),
      );
    });
  });

  describe("getMissions", () => {
    it("should return missions", async () => {
      await service.getMissions("t1");
      expect(mockPrismaService.session.findMany).toHaveBeenCalled();
    });
  });

  describe("updateAvatar", () => {
    it("should update avatar", async () => {
      await service.updateAvatar("t1", "url");
      expect(mockPrismaService.formateur.update).toHaveBeenCalled();
    });
  });

  describe("addUnavailability", () => {
    it("should add unavailability correctly for a single date", async () => {
      mockPrismaService.$transaction.mockResolvedValue([{ id: "1" }]);
      const res = await service.addUnavailability("t1", "2024-01-01", "AM");
      expect(res).toEqual([{ id: "1" }]);
      expect(mockPrismaService.$transaction).toHaveBeenCalled();
    });

    it("should add unavailability correctly for a date range", async () => {
      mockPrismaService.$transaction.mockResolvedValue([
        { id: "1" },
        { id: "2" },
      ]);
      const res = await service.addUnavailability(
        "t1",
        "2024-01-01",
        "ALL_DAY",
        "2024-01-02",
      );
      expect(res).toEqual([{ id: "1" }, { id: "2" }]);
      expect(mockPrismaService.$transaction).toHaveBeenCalled();
    });

    it("should throw on invalid start date", async () => {
      await expect(
        service.addUnavailability("t1", "invalid", "AM"),
      ).rejects.toThrow(BadRequestException);
    });

    it("should throw on invalid end date", async () => {
      await expect(
        service.addUnavailability("t1", "2024-01-01", "AM", "invalid"),
      ).rejects.toThrow(BadRequestException);
    });

    it("should throw if end date is before start date", async () => {
      await expect(
        service.addUnavailability("t1", "2024-01-02", "AM", "2024-01-01"),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe("removeUnavailability", () => {
    it("should remove unavailability correctly", async () => {
      mockPrismaService.trainerUnavailability.findUnique.mockResolvedValue({
        id: "1",
        trainerId: "t1",
      });
      mockPrismaService.trainerUnavailability.delete.mockResolvedValue({
        id: "1",
      });
      const res = await service.removeUnavailability("1", "t1");
      expect(res).toEqual({ id: "1" });
      expect(mockPrismaService.trainerUnavailability.delete).toHaveBeenCalled();
    });

    it("should throw if not found", async () => {
      mockPrismaService.trainerUnavailability.findUnique.mockResolvedValue(
        null,
      );
      await expect(service.removeUnavailability("1", "t1")).rejects.toThrow(
        BadRequestException,
      );
    });

    it("should throw if not authorized", async () => {
      mockPrismaService.trainerUnavailability.findUnique.mockResolvedValue({
        id: "1",
        trainerId: "t2",
      });
      await expect(service.removeUnavailability("1", "t1")).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe("addExceptionalAvailability", () => {
    it("should add availability correctly", async () => {
      mockPrismaService.trainerAvailability.upsert.mockResolvedValue({
        id: "1",
      });
      const res = await service.addExceptionalAvailability(
        "t1",
        "2024-01-01",
        "AM",
      );
      expect(res).toEqual({ id: "1" });
      expect(mockPrismaService.trainerAvailability.upsert).toHaveBeenCalled();
    });

    it("should throw on invalid date", async () => {
      await expect(
        service.addExceptionalAvailability("t1", "invalid", "AM"),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe("removeExceptionalAvailability", () => {
    it("should remove availability correctly", async () => {
      mockPrismaService.trainerAvailability.findUnique.mockResolvedValue({
        id: "1",
        trainerId: "t1",
      });
      mockPrismaService.trainerAvailability.delete.mockResolvedValue({
        id: "1",
      });
      const res = await service.removeExceptionalAvailability("1", "t1");
      expect(res).toEqual({ id: "1" });
      expect(mockPrismaService.trainerAvailability.delete).toHaveBeenCalled();
    });

    it("should throw if not found", async () => {
      mockPrismaService.trainerAvailability.findUnique.mockResolvedValue(null);
      await expect(
        service.removeExceptionalAvailability("1", "t1"),
      ).rejects.toThrow(BadRequestException);
    });

    it("should throw if not authorized", async () => {
      mockPrismaService.trainerAvailability.findUnique.mockResolvedValue({
        id: "1",
        trainerId: "t2",
      });
      await expect(
        service.removeExceptionalAvailability("1", "t1"),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe("ensureCalendarToken", () => {
    it("should return existing token", async () => {
      mockPrismaService.formateur.findUnique.mockResolvedValue({
        calendarToken: "tok",
      });
      expect(await service.ensureCalendarToken("t1")).toBe("tok");
    });

    it("should generate new token", async () => {
      mockPrismaService.formateur.findUnique.mockResolvedValue({
        calendarToken: null,
      });
      await service.ensureCalendarToken("t1");
      expect(mockPrismaService.formateur.update).toHaveBeenCalled();
    });

    it("should throw if trainer not found", async () => {
      mockPrismaService.formateur.findUnique.mockResolvedValue(null);
      await expect(service.ensureCalendarToken("t1")).rejects.toThrow(
        BadRequestException,
      );
    });
  });
});
