import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import Button from '../../../frontend/components/Button';
import Field from '../../../frontend/components/Field';
import { useServices } from '../../../frontend/state/ServicesStore';
import { colors, radius, spacing, type } from '../../../frontend/theme';

/**
 * Admin profile: the staff account's email, a password change and sign-out.
 * The same abilities as the patient profile, through the same endpoints
 * (GET /auth/me, PATCH /auth/me/password). Signing out sends the admin back
 * to sign-in (src/app/_layout.js).
 */

// The rules the server checks (server/src/api/validation/rules.js).
const PASSWORD_RULES = [
  { label: '8+ characters', test: (value) => value.length >= 8 },
  { label: '1 uppercase letter', test: (value) => /[A-Z]/.test(value) },
  { label: '1 lowercase letter', test: (value) => /[a-z]/.test(value) },
  { label: '1 number', test: (value) => /\d/.test(value) },
  { label: '1 special character', test: (value) => /[^A-Za-z0-9]/.test(value) },
];

export default function AdminProfile() {
  const { patient, userEmail, changePassword, logout } = useServices();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const checks = useMemo(
    () => PASSWORD_RULES.map((rule) => ({ ...rule, met: rule.test(newPassword) })),
    [newPassword]
  );
  const mismatch = Boolean(confirmPassword) && confirmPassword !== newPassword;

  const clearNotes = () => {
    setMessage('');
    setError('');
  };

  async function savePassword() {
    clearNotes();
    if (checks.some((rule) => !rule.met)) {
      setError('Password does not meet all requirements.');
      return;
    }
    if (!confirmPassword || mismatch) {
      setError(confirmPassword ? 'Passwords do not match.' : 'Please confirm your password.');
      return;
    }
    const result = await changePassword(newPassword);
    if (result.error) {
      setError(result.fields?.password ?? result.message);
      return;
    }
    setNewPassword('');
    setConfirmPassword('');
    setMessage('Password updated.');
  }

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>STAFF ACCOUNT</Text>
          {patient?.name ? <Text style={styles.name}>{patient.name}</Text> : null}
          <Text style={styles.email}>{userEmail || 'No email on file'}</Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Change password</Text>
          <Field
            label="New password"
            value={newPassword}
            onChangeText={(value) => {
              setNewPassword(value);
              clearNotes();
            }}
            placeholder="Enter a new password"
            secureTextEntry
            textContentType="none"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            maxLength={64}
            returnKeyType="next"
            required
          >
            <View style={styles.requirements}>
              <Text style={[type.label, styles.requirementsTitle]}>Password requirements</Text>
              {checks.map((rule) => (
                <View key={rule.label} style={styles.ruleRow}>
                  <Text style={[styles.ruleMark, rule.met && styles.ruleMet]}>{rule.met ? '✓' : '•'}</Text>
                  <Text style={[type.secondary, rule.met && styles.ruleMet]}>{rule.label}</Text>
                </View>
              ))}
            </View>
          </Field>

          <Field
            label="Confirm new password"
            value={confirmPassword}
            onChangeText={(value) => {
              setConfirmPassword(value);
              clearNotes();
            }}
            error={mismatch ? 'Passwords do not match.' : undefined}
            helper={confirmPassword && !mismatch ? 'Passwords match.' : 'Re-enter your new password.'}
            placeholder="Re-enter new password"
            secureTextEntry
            textContentType="none"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            maxLength={64}
            returnKeyType="done"
            onSubmitEditing={savePassword}
            required
          />

          {error ? <Text style={styles.note}>{error}</Text> : null}
          {message ? <Text style={styles.note}>{message}</Text> : null}
          <Button label="Update password" onPress={savePassword} style={styles.updateButton} />
        </View>

        <Button label="Log out" variant="danger" onPress={logout} style={styles.logoutButton} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    padding: spacing.lg,
    paddingBottom: spacing.xxxl,
  },
  section: {
    marginBottom: spacing.xl,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  sectionLabel: { ...type.label, fontSize: 10 },
  name: { ...type.heading, marginTop: spacing.sm },
  email: { ...type.body, marginTop: spacing.xs },
  sectionTitle: { ...type.heading, marginBottom: spacing.lg },
  requirements: {
    marginTop: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.raised,
    borderRadius: radius.sm,
  },
  requirementsTitle: { marginBottom: spacing.xs, fontSize: 10 },
  ruleRow: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.xs },
  ruleMark: { width: 18, color: colors.muted, fontSize: 16, textAlign: 'center' },
  ruleMet: { color: colors.accentText, fontWeight: '700' },
  note: { color: colors.accentText, fontSize: 13, fontWeight: '600' },
  updateButton: { marginTop: spacing.md },
  logoutButton: { marginTop: spacing.sm },
});
