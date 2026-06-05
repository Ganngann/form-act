import { Injectable, HttpException, HttpStatus } from "@nestjs/common";

@Injectable()
export class CompanyService {
  async validateVat(fullVatNumber: string) {
    // Remove spaces/dots/dashes
    const cleanVat = fullVatNumber.replace(/[^A-Z0-9]/gi, "").toUpperCase();

    if (cleanVat.length < 4) {
      throw new HttpException("Invalid VAT format", HttpStatus.BAD_REQUEST);
    }

    const countryCode = cleanVat.substring(0, 2);
    const vatNumber = cleanVat.substring(2);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000); // 🛡️ Sentinel: 10s timeout to prevent DoS via hanging requests

    try {
      const response = await fetch(
        `https://ec.europa.eu/taxation_customs/vies/rest-api/ms/${countryCode}/vat/${vatNumber}`,
        { signal: controller.signal },
      );
      clearTimeout(timeout);

      if (!response.ok) {
        // If 404/400, it might mean invalid input, but 500 is VIES down
        // We can fallback or throw
        const errorText = await response.text();
        console.error("VIES Error:", response.status, errorText);
        throw new HttpException(
          `VIES API Error: ${response.status}`,
          HttpStatus.BAD_GATEWAY,
        );
      }

      const data = await response.json();

      if (!data.isValid) {
        // It's a valid request but the VAT is not valid
        return {
          isValid: false,
          companyName: "",
          address: "",
        };
      }

      return {
        isValid: true,
        companyName: data.name,
        address: data.address,
        vatNumber: cleanVat,
      };
    } catch (error: unknown) {
      clearTimeout(timeout);
      console.error("VIES Exception:", error);

      if (error instanceof Error && error.name === "AbortError") {
        throw new HttpException(
          "VIES API timeout: Request took too long",
          HttpStatus.GATEWAY_TIMEOUT,
        );
      }

      if (error instanceof HttpException) throw error;
      throw new HttpException(
        "Error connecting to VIES",
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }
}
