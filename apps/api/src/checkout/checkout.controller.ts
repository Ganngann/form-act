import {
  Controller,
  Post,
  Body,
  ValidationPipe,
  UsePipes,
  UseGuards,
} from "@nestjs/common";
import { CheckoutService } from "./checkout.service";
import { CreateBookingDto } from "./create-booking.dto";
import { LoginThrottlerGuard } from "../auth/login-throttler.guard";

@Controller("checkout")
export class CheckoutController {
  constructor(private readonly checkoutService: CheckoutService) {}

  @Post()
  @UseGuards(LoginThrottlerGuard)
  @UsePipes(new ValidationPipe({ transform: true }))
  async checkout(@Body() createBookingDto: CreateBookingDto) {
    return this.checkoutService.processCheckout(createBookingDto);
  }
}
