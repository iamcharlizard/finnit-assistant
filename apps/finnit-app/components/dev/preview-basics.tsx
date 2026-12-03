import { ArrowRight, Plus, Wallet } from 'lucide-react-native';

import { TwView } from '@finnit/ui-native/lib/tw';
import { Badge } from '@finnit/ui-native/components/ui/badge';
import { Button } from '@finnit/ui-native/components/ui/button';
import { CalculatorInput } from '@finnit/ui-native/components/ui/calculator-input';
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@finnit/ui-native/components/ui/card';
import { GlassSurface } from '@finnit/ui-native/components/ui/glass-surface';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { LogoSpinner } from '@finnit/ui-native/components/ui/logo-spinner';
import { MoneyInput } from '@finnit/ui-native/components/ui/money-input';
import { Progress } from '@finnit/ui-native/components/ui/progress';
import { Segmented } from '@finnit/ui-native/components/ui/segmented';
import { Text } from '@finnit/ui-native/components/ui/text';
import {
  HeadlineLg,
  LabelSm,
} from '@finnit/ui-native/components/ui/typography';

/** Development only: the theme preview's basic components (card, badges, buttons, inputs) in one palette. */
export function PreviewBasics({
  theme,
  amount,
  setAmount,
  period,
  setPeriod,
}: {
  theme: string;
  amount: string;
  setAmount: (value: string) => void;
  period: 'month' | 'year';
  setPeriod: (value: 'month' | 'year') => void;
}) {
  return (
    <>
      <LabelSm>{theme}</LabelSm>
      <HeadlineLg>$ 12,480.50</HeadlineLg>
      <Card>
        <CardHeader>
          <TwView className="flex-1 gap-1">
            <CardTitle>Cuenta de nómina</CardTitle>
            <CardDescription>BBVA ·· 4821</CardDescription>
          </TwView>
          <Icon icon={Wallet} color="--brand-ink" />
        </CardHeader>
        <TwView className="flex-row flex-wrap gap-2">
          <Badge label="Ingreso" variant="income" />
          <Badge label="Gasto" variant="expense" />
          <Badge label="Marca" variant="brand" />
          <Badge label="Neutro" variant="muted" />
        </TwView>
        <Text className="text-income">+ $ 1,250.00</Text>
      </Card>
      <TwView className="flex-row flex-wrap gap-2">
        <Button
          label="Guardar"
          trailing={
            <Icon icon={ArrowRight} size={16} color="--primary-foreground" />
          }
        />
        <Button label="Nuevo" variant="secondary" icon={Plus} />
        <Button label="Cancelar" variant="outline" />
        <Button label="Agregar" variant="ghost" size="icon" icon={Plus} />
      </TwView>
      <MoneyInput label="Monto" value={amount} onValueChange={setAmount} />
      <CalculatorInput
        label="Monto (calculadora)"
        value={amount}
        onValueChange={setAmount}
      />
      <Segmented
        options={[
          { value: 'month', label: 'Mes' },
          { value: 'year', label: 'Año' },
        ]}
        value={period}
        onValueChange={setPeriod}
      />
      <Progress value={62} />
      <TwView className="items-center">
        <LogoSpinner size={40} />
      </TwView>
      <GlassSurface className="h-16 flex-row items-center justify-around rounded-full">
        <Text weight="medium">Inicio</Text>
        <Text weight="medium" className="text-on-surface-variant">
          Movimientos
        </Text>
      </GlassSurface>
    </>
  );
}
