import { useLocalSearchParams } from 'expo-router';

import { resetTokenOf } from '@finnit/core/account/password-reset';

import { ResetPasswordScreen } from '@/screens/auth/reset-password-screen';

/**
 * Public: the password reset email's link, `https://<web>/reset-password?token=`,
 * opens here when the app is installed (universal links / App Links).
 */
export default function ResetPassword() {
  const { token } = useLocalSearchParams<{ token?: string | string[] }>();
  return <ResetPasswordScreen token={resetTokenOf(token)} />;
}
