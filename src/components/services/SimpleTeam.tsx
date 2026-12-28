import React, { useEffect, useState } from 'react';
import { Linking, Platform, Share, Text, View } from 'react-native';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Check, Plus } from 'lucide-react-native';
import * as Clipboard from 'expo-clipboard';
import * as ExpoLinking from 'expo-linking';
import { usePaymentsPalette } from '@/components/payments/payments-ui';
import { ListCard, ListRow, SettingsFrame } from '@/components/services/SettingsFrame';
import { Chip, ErrorLine, Field, Group, SavedLine, ServicesButton, TextButton } from '@/components/services/services-ui';
import { buildTeamInviteLink } from '@/lib/fyll-app-url';
import { fetchBusinessPrimaryLink } from '@/lib/primary-account';
import useAuthStore, { type PendingInvite, type TeamMember, type TeamRole } from '@/lib/state/auth-store';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { useSettingsBack } from '@/lib/useSettingsBack';

const ROLE_LABEL: Record<TeamRole, string> = { admin: 'Admin', manager: 'Manager', staff: 'Staff' };
const ROLE_DETAIL: Record<TeamRole, string> = {
  admin: 'Everything, including settings, bank accounts and the team',
  manager: 'Day-to-day work, without settings or the team',
  staff: 'Invoices, bookings and customers. No settings.',
};

const timeLeft = (expiresAt: string) => {
  const ms = new Date(expiresAt).getTime() - Date.now();
  const days = Math.floor(ms / 86_400_000);
  if (days > 0) return `${days} day${days > 1 ? 's' : ''} left`;
  const hours = Math.floor(ms / 3_600_000);
  return hours > 0 ? `${hours} hour${hours > 1 ? 's' : ''} left` : 'Expiring soon';
};

const inviteLink = (code: string) => (Platform.OS === 'web' ? buildTeamInviteLink(code) : ExpoLinking.createURL(`/login?invite=${code}`));

type View_ = { kind: 'list' } | { kind: 'member'; id: string } | { kind: 'invite' } | { kind: 'pending'; id: string };

// Fyll Services team: the same people and invites as Fyll Ops, laid out like Bank accounts.
// One plain list; tapping a person or an invite opens it in place of the list.
export function SimpleTeam() {
  const palette = usePaymentsPalette();
  const { isMobile } = useBreakpoint();
  const goBack = useSettingsBack();
  const currentUser = useAuthStore((s) => s.currentUser);
  const teamMembers = useAuthStore((s) => s.teamMembers);
  const pendingInvites = useAuthStore((s) => s.pendingInvites);
  const updateTeamMember = useAuthStore((s) => s.updateTeamMember);
  const removeTeamMember = useAuthStore((s) => s.removeTeamMember);
  const createInvite = useAuthStore((s) => s.createInvite);
  const cancelInvite = useAuthStore((s) => s.cancelInvite);
  const refreshTeamData = useAuthStore((s) => s.refreshTeamData);
  const businessId = useAuthStore((s) => s.businessId);
  const isAdmin = currentUser?.role === 'admin';
  // The owner's primary email is on the team as an admin and can never be removed.
  const primary = useQuery({ queryKey: ['primary-link', businessId], enabled: Boolean(businessId) && isAdmin, queryFn: () => fetchBusinessPrimaryLink(businessId!) });
  const ownerEmail = primary.data?.primaryEmail.trim().toLowerCase() ?? '';

  const [view, setView] = useState<View_>({ kind: 'list' });
  const [notice, setNotice] = useState<string>('');
  const [problem, setProblem] = useState<string>('');
  const [name, setName] = useState<string>('');
  const [role, setRole] = useState<TeamRole>('staff');
  const [email, setEmail] = useState<string>('');
  const [confirming, setConfirming] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [made, setMade] = useState<PendingInvite | null>(null);

  useEffect(() => { refreshTeamData().catch(() => undefined); }, [refreshTeamData]);

  const invites = pendingInvites.filter((invite) => !teamMembers.some((member) => member.email.toLowerCase() === invite.email.toLowerCase()));
  const member = view.kind === 'member' ? teamMembers.find((item) => item.id === view.id) : undefined;
  const pending = view.kind === 'pending' ? invites.find((item) => item.id === view.id) : view.kind === 'invite' ? made : null;
  const isOwner = (item: TeamMember) => Boolean(ownerEmail) && item.email.trim().toLowerCase() === ownerEmail;

  const go = (next: View_) => { setProblem(''); setConfirming(false); setCopied(false); setView(next); };
  const toList = (saved?: string) => { setNotice(saved ?? ''); setMade(null); go({ kind: 'list' }); };
  const openMember = (item: TeamMember) => { setNotice(''); setName(item.name); setRole(item.role); go({ kind: 'member', id: item.id }); };
  const openInvite = () => { setNotice(''); setEmail(''); setRole('staff'); setMade(null); go({ kind: 'invite' }); };

  const saveMember = useMutation({
    mutationFn: async () => {
      if (!member) return;
      if (!name.trim()) throw new Error('Add their name.');
      const admins = teamMembers.filter((item) => item.role === 'admin');
      if (member.role === 'admin' && role !== 'admin' && admins.length <= 1) throw new Error('The team needs at least one admin.');
      if (member.role === 'admin' && role !== 'admin' && isOwner(member)) throw new Error('The owner always stays an admin.');
      await updateTeamMember(member.id, { name: name.trim(), role });
    },
    onSuccess: () => toList('Saved.'),
    onError: (error) => setProblem(error instanceof Error && error.message ? error.message : 'That did not save. Try again.'),
  });

  const remove = useMutation({
    mutationFn: async () => {
      if (!member) return '';
      await removeTeamMember(member.id);
      return member.name.split(' ')[0] || member.email;
    },
    onSuccess: (who) => toList(`${who || 'They'} ${who ? 'is' : 'are'} off the team.`),
    onError: () => setProblem('Could not remove them. Try again.'),
  });
  const removeBlock = !member ? '' : member.id === currentUser?.id ? 'You cannot remove yourself.'
    : isOwner(member) ? 'This is the owner, so they stay on the team.'
      : member.role === 'admin' && teamMembers.filter((item) => item.role === 'admin').length <= 1 ? 'The team needs at least one admin.' : '';

  const invite = useMutation({
    mutationFn: async () => {
      const address = email.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) throw new Error('Check the email address.');
      if (teamMembers.some((item) => item.email.toLowerCase() === address.toLowerCase())) throw new Error('They are already on the team.');
      if (invites.some((item) => item.email.toLowerCase() === address.toLowerCase())) throw new Error('They already have an invite. Find it under Invites.');
      return createInvite(address, role, currentUser?.name || 'Admin');
    },
    onSuccess: (created) => { setMade(created); setNotice(''); refreshTeamData().catch(() => undefined); },
    onError: (error) => setProblem(error instanceof Error && error.message ? error.message : 'Could not make the invite. Try again.'),
  });

  const cancel = useMutation({
    mutationFn: async () => { if (pending) await cancelInvite(pending.id); },
    onSuccess: () => { refreshTeamData().catch(() => undefined); toList('Invite cancelled.'); },
    onError: () => setProblem('Could not cancel the invite. Try again.'),
  });

  const inviteMessage = (item: PendingInvite) => `You're invited to join the team on Fyll Services as ${ROLE_LABEL[item.role]}.\n\nJoin here: ${inviteLink(item.inviteCode)}\n\nInvite code: ${item.inviteCode} (works for 7 days)`;
  const copy = async (item: PendingInvite) => { await Clipboard.setStringAsync(inviteLink(item.inviteCode)); setCopied(true); };
  const whatsapp = (item: PendingInvite) => { void Linking.openURL(`https://wa.me/?text=${encodeURIComponent(inviteMessage(item))}`); };
  const share = (item: PendingInvite) => { void Share.share({ message: inviteMessage(item) }).catch(() => undefined); };

  const roleChoice = (current: TeamRole) => (
    <Group title="What they can do">
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {(['admin', 'staff', ...(current === 'manager' ? ['manager' as const] : [])] as TeamRole[]).map((item) => (
          <Chip key={item} label={ROLE_LABEL[item]} selected={role === item} onPress={() => setRole(item)} />
        ))}
      </View>
      <Text style={{ color: palette.muted, fontSize: 13, lineHeight: 18 }}>{ROLE_DETAIL[role]}</Text>
    </Group>
  );
  const buttonWrap = { alignSelf: isMobile ? 'stretch' as const : 'flex-start' as const, minWidth: isMobile ? undefined : 220 };

  const title = view.kind === 'member' ? (member?.name || 'Team member') : view.kind === 'invite' ? (made ? 'Invite ready' : 'Invite someone') : view.kind === 'pending' ? 'Invite' : 'Team';
  const back = view.kind === 'list' ? goBack : () => toList();

  if (!isAdmin) {
    return (
      <SettingsFrame title="Team" onBack={goBack}>
        <Text style={{ color: palette.muted, fontSize: 15, lineHeight: 22 }}>Only the business owner or an admin can change the team.</Text>
      </SettingsFrame>
    );
  }

  return (
    <SettingsFrame title={title} sub={view.kind === 'list' ? 'People who help you. Each one signs in with their own email.' : undefined} onBack={back}>
      {view.kind === 'list' ? (
        <>
          <SavedLine text={notice} />
          <ListCard>
            {teamMembers.map((item, index) => (
              <ListRow
                key={item.id}
                first={index === 0}
                title={item.name || item.email}
                tag={item.id === currentUser?.id ? 'You' : isOwner(item) ? 'Owner' : undefined}
                sub={`${item.email} · ${ROLE_LABEL[item.role]}`}
                onPress={() => openMember(item)}
              />
            ))}
          </ListCard>
          {invites.length ? (
            <View style={{ gap: 10 }}>
              <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600' }}>Invites waiting</Text>
              <ListCard>
                {invites.map((item, index) => (
                  <ListRow key={item.id} first={index === 0} title={item.email} sub={`${ROLE_LABEL[item.role]} · ${timeLeft(item.expiresAt)}`} onPress={() => { setNotice(''); go({ kind: 'pending', id: item.id }); }} />
                ))}
              </ListCard>
            </View>
          ) : null}
          <View style={buttonWrap}>
            <ServicesButton label="Invite someone" Icon={Plus} kind="plain" onPress={openInvite} />
          </View>
        </>
      ) : null}

      {view.kind === 'member' && member ? (
        <View style={{ gap: 16 }}>
          <Field label="Name" value={name} onChangeText={(text) => { setName(text); setProblem(''); }} placeholder="Their name" autoCapitalize="words" />
          <View style={{ gap: 7 }}>
            <Text style={{ color: palette.muted, fontSize: 13 }}>Email</Text>
            <Text style={{ color: palette.text, fontSize: 15 }}>{member.email}</Text>
          </View>
          {roleChoice(member.role)}
          <ErrorLine text={problem} />
          <View style={buttonWrap}>
            <ServicesButton label="Save" onPress={() => saveMember.mutate()} busy={saveMember.isPending} disabled={name.trim() === member.name && role === member.role} />
          </View>
          <View style={{ flexDirection: 'row', justifyContent: isMobile ? 'center' : 'flex-start' }}>
            {removeBlock ? <Text style={{ color: palette.faint, fontSize: 13 }}>{removeBlock}</Text> : (
              <TextButton label={confirming ? `Yes, remove ${member.name.split(' ')[0] || 'them'}` : 'Remove from the team'} danger disabled={remove.isPending} onPress={() => (confirming ? remove.mutate() : setConfirming(true))} />
            )}
          </View>
        </View>
      ) : null}

      {view.kind === 'invite' && !made ? (
        <View style={{ gap: 16 }}>
          <Field label="Their email" value={email} onChangeText={(text) => { setEmail(text); setProblem(''); }} placeholder="name@email.com" keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
          {roleChoice('staff')}
          <ErrorLine text={problem} />
          <View style={buttonWrap}>
            <ServicesButton label="Make the invite" onPress={() => invite.mutate()} busy={invite.isPending} disabled={!email.trim()} />
          </View>
        </View>
      ) : null}

      {(view.kind === 'pending' || (view.kind === 'invite' && made)) && pending ? (
        <View style={{ gap: 16 }}>
          {view.kind === 'invite' ? <SavedLine text={`Invite made for ${pending.email}. Send it to them.`} /> : null}
          <View style={{ gap: 4 }}>
            <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600' }}>{pending.email}</Text>
            <Text style={{ color: palette.muted, fontSize: 13 }}>{ROLE_LABEL[pending.role]} · {timeLeft(pending.expiresAt)}</Text>
          </View>
          <View style={{ gap: 6 }}>
            <Text style={{ color: palette.muted, fontSize: 13 }}>Invite code</Text>
            <Text selectable style={{ color: palette.text, fontSize: 22, fontWeight: '600', letterSpacing: 2 }}>{pending.inviteCode}</Text>
          </View>
          <View style={{ gap: 10, ...buttonWrap }}>
            <ServicesButton label="Send on WhatsApp" onPress={() => whatsapp(pending)} />
            <ServicesButton label={copied ? 'Link copied' : 'Copy the link'} Icon={copied ? Check : undefined} kind="plain" onPress={() => { void copy(pending); }} />
            {Platform.OS !== 'web' ? <ServicesButton label="Share another way" kind="plain" onPress={() => share(pending)} /> : null}
          </View>
          <ErrorLine text={problem} />
          <View style={{ flexDirection: 'row', justifyContent: isMobile ? 'center' : 'flex-start' }}>
            <TextButton label={confirming ? 'Yes, cancel this invite' : 'Cancel invite'} danger disabled={cancel.isPending} onPress={() => (confirming ? cancel.mutate() : setConfirming(true))} />
          </View>
        </View>
      ) : null}
    </SettingsFrame>
  );
}
