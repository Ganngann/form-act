import { Test, TestingModule } from "@nestjs/testing";
import { CheckoutController } from "./checkout.controller";
import { CheckoutService } from "./checkout.service";
import { CreateBookingDto } from "./create-booking.dto";
import { UnauthorizedException } from "@nestjs/common";
import { Request } from "express";

describe("CheckoutController", () => {
  let controller: CheckoutController;
  let service: CheckoutService;

  const mockCheckoutService = {
    processCheckout: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [CheckoutController],
      providers: [
        {
          provide: CheckoutService,
          useValue: mockCheckoutService,
        },
      ],
    }).compile();

    controller = module.get<CheckoutController>(CheckoutController);
    service = module.get<CheckoutService>(CheckoutService);
  });

  it("should be defined", () => {
    expect(controller).toBeDefined();
  });

  describe("checkout", () => {
    it("should process checkout", async () => {
      const dto = new CreateBookingDto();
      dto.email = "test@example.com";
      const req = { user: { email: "test@example.com" } } as unknown as Request;
      mockCheckoutService.processCheckout.mockResolvedValue({ success: true });

      const result = await controller.checkout(dto, req);
      expect(result).toEqual({ success: true });
      expect(service.processCheckout).toHaveBeenCalledWith(dto, req.user);
    });

    it("should throw UnauthorizedException if email mismatches", async () => {
      const dto = new CreateBookingDto();
      dto.email = "test@example.com";
      const req = {
        user: { email: "different@example.com" },
      } as unknown as Request;

      await expect(controller.checkout(dto, req)).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });
});
