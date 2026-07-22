import {
  Controller,
  Post,
  Body,
  ValidationPipe,
  UsePipes,
  Req,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";
import { CheckoutService } from "./checkout.service";
import { CreateBookingDto } from "./create-booking.dto";
import { OptionalJwtAuthGuard } from "../auth/optional-jwt-auth.guard";
import { Request } from "express";

@Controller("checkout")
export class CheckoutController {
  constructor(private readonly checkoutService: CheckoutService) {}

  @Post()
  @UseGuards(OptionalJwtAuthGuard)
  @UsePipes(new ValidationPipe({ transform: true }))
  async checkout(
    @Body() createBookingDto: CreateBookingDto,
    @Req() req: Request,
  ) {
    const user = req.user as { email?: string } | undefined;
    if (user && user.email !== createBookingDto.email) {
      throw new UnauthorizedException("Email mismatch with logged-in user.");
    }
    return this.checkoutService.processCheckout(createBookingDto, user);
  }
}
