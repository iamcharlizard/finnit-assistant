import { Module } from '@nestjs/common';
import { ExchangeRatesService } from './exchange-rates.service';

/** Official peso-dollar rates from Banco de México (DOF and FIX). */
@Module({
  providers: [ExchangeRatesService],
  exports: [ExchangeRatesService],
})
export class ExchangeRatesModule {}
