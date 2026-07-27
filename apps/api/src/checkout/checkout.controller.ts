import {
  Controller,
  Post,
  Body,
  ValidationPipe,
  UsePipes,
  UseGuards,
  Request,
} from "@nestjs/common";
import { CheckoutService } from "./checkout.service";
import { CreateBookingDto } from "./create-booking.dto";
import { OptionalAuthGuard } from "../auth/optional-auth.guard";

@Controller("checkout")
export class CheckoutController {
  constructor(private readonly checkoutService: CheckoutService) {}

  @Post()
  @UseGuards(OptionalAuthGuard)
  @UsePipes(new ValidationPipe({ transform: true }))
  async checkout(@Body() createBookingDto: CreateBookingDto, @Request() req) {
    return this.checkoutService.processCheckout(
      createBookingDto,
      req.user?.userId,
    );
  }
}
