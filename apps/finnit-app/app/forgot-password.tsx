import { useLocalSearchParams } from 'expo-router';

import { ForgotPasswordScreen } from '@/screens/auth/forgot-password-screen';

/** Public: "¿Olvidaste tu contraseña?" from the login (`?email=` prefills it). */
export default function ForgotPassword() {
  const { email } = useLocalSearchParams<{ email?: string }>();
  return <ForgotPasswordScreen initialEmail={typeof email === 'string' ? email : undefined} />;
}
