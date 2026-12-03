import {
  CircleArrowDown,
  CircleArrowUp,
  House,
  List,
  Wallet,
} from 'lucide-react-native';

import { BottomNavBar } from '@finnit/ui-native/components/navigation/bottom-nav-bar';

const noop = () => {};

/** Development only: the bottom bar over the theme preview (?bar=1). */
export function PreviewBottomBar() {
  return (
    <BottomNavBar
      label="Navegación"
      tabs={[
        {
          key: 'home',
          label: 'Inicio',
          icon: House,
          active: true,
          onPress: noop,
        },
        {
          key: 'history',
          label: 'Movimientos',
          icon: List,
          active: false,
          onPress: noop,
        },
        {
          key: 'accounts',
          label: 'Cuentas',
          icon: Wallet,
          active: false,
          onPress: noop,
        },
      ]}
      more={{ label: 'Más', active: false, onPress: noop }}
      addLabel="Nuevo movimiento"
      closeLabel="Cerrar"
      actions={[
        {
          key: 'expense',
          label: 'Gasto',
          icon: CircleArrowUp,
          tone: '--expense',
          onPress: noop,
        },
        {
          key: 'income',
          label: 'Ingreso',
          icon: CircleArrowDown,
          tone: '--income',
          onPress: noop,
        },
      ]}
    />
  );
}
