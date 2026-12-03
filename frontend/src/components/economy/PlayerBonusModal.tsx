import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { economyApi } from '../../services/api/economy.api';
import { finesApi } from '../../services/api/fines.api';
import { BONUS_MAX_AMOUNT, BONUS_REASON_MAX_LENGTH, bonusesApi } from '../../services/api/finances.api';
import type { ShopLedgerEntry } from '../../services/api/shop.api';
import { formatInstant } from '../../utils/dateUtils';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Modal from '../ui/Modal';
import Skeleton from '../ui/Skeleton';
import { useToast } from '../ui/toastContext';
import { splitBonuses } from './economyDisplay';
import { economyErrorMessage } from './economyErrors';
import { formatMoney } from './shopItems';
// Same layout as the fines dialog, so it shares its styles.
import './PlayerFinesModal.css';

const LEDGER_PAGE_SIZE = 50;

export interface BonusPlayer {
  playerId: string;
  name: string;
}

interface BonusBodyProps {
  player: BonusPlayer;
  onChanged?: () => void;
}

function BonusBody({ player, onChanged }: BonusBodyProps) {
  const { t, i18n } = useTranslation();
  const { showToast } = useToast();
  const fieldId = useId();

  const [symbol, setSymbol] = useState('$');
  const [entries, setEntries] = useState<ShopLedgerEntry[]>([]);
  const [balance, setBalance] = useState<number | null>(null);
  const [nextCursor, setNextCursor] = useState<string | undefined>();
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmRescind, setConfirmRescind] = useState<string | null>(null);

  const money = useCallback((value: number) => formatMoney(value, symbol, i18n.language), [symbol, i18n.language]);

  const loadLedger = useCallback(async (signal?: AbortSignal) => {
    const page = await finesApi.getPlayerLedger(player.playerId, { limit: LEDGER_PAGE_SIZE }, signal);
    if (signal?.aborted) return;
    setEntries(page.items);
    setBalance(page.balance);
    setNextCursor(page.nextCursor);
  }, [player.playerId]);

  useEffect(() => {
    const controller = new AbortController();
    const loadAll = async () => {
      try {
        const [config] = await Promise.all([
          economyApi.getConfig(controller.signal),
          loadLedger(controller.signal),
        ]);
        if (controller.signal.aborted) return;
        setSymbol(config.settings.currencySymbol);
        setLoadFailed(false);
      } catch {
        if (!controller.signal.aborted) setLoadFailed(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    void loadAll();
    return () => controller.abort();
  }, [loadLedger]);

  const loadMore = async () => {
    if (!nextCursor) return;
    setLoadingMore(true);
    try {
      const page = await finesApi.getPlayerLedger(player.playerId, { cursor: nextCursor, limit: LEDGER_PAGE_SIZE });
      setEntries((current) => [...current, ...page.items]);
      setNextCursor(page.nextCursor);
    } catch (err) {
      setError(economyErrorMessage(err, t, t('economyBonus.loadFailed')));
    } finally {
      setLoadingMore(false);
    }
  };

  const { bonuses, rescinded } = useMemo(() => splitBonuses(entries), [entries]);

  const parsedAmount = Number(amount);
  const amountValid = amount.trim() !== '' && Number.isSafeInteger(parsedAmount)
    && parsedAmount > 0 && parsedAmount <= BONUS_MAX_AMOUNT;
  const trimmedReason = reason.trim();
  const canIssue = amountValid && trimmedReason.length > 0;

  const issue = async (event: FormEvent) => {
    event.preventDefault();
    if (!canIssue) return;
    setBusy(true);
    setError(null);
    try {
      const result = await bonusesApi.issue(player.playerId, { amount: parsedAmount, reason: trimmedReason, requestId });
      showToast(t('economyBonus.issued', { name: player.name, amount: money(result.entry.amount) }), 'success');
      setAmount('');
      setReason('');
      setRequestId(crypto.randomUUID());
      await loadLedger();
      onChanged?.();
    } catch (err) {
      setError(economyErrorMessage(err, t, t('economyBonus.issueFailed')));
    } finally {
      setBusy(false);
    }
  };

  const rescind = async (entryId: string) => {
    setBusy(true);
    setError(null);
    try {
      await bonusesApi.rescind(entryId);
      showToast(t('economyBonus.rescinded'), 'success');
      setConfirmRescind(null);
      await loadLedger();
      onChanged?.();
    } catch (err) {
      setError(economyErrorMessage(err, t, t('economyBonus.rescindFailed')));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <Skeleton variant="block" count={3} />;

  return (
    <div className="fines-modal">
      {loadFailed && <p className="fines-modal__error" role="alert">{t('economyBonus.loadFailed')}</p>}
      {error && <p className="fines-modal__error" role="alert">{error}</p>}
      {balance !== null && (
        <p className={`fines-modal__balance${balance < 0 ? ' fines-modal__balance--debt' : ''}`}>
          {t('economyFines.balance', { amount: money(balance) })}
        </p>
      )}

      <form className="fines-modal__form" onSubmit={issue}>
        <h3 className="fines-modal__heading">{t('economyBonus.issueHeading')}</h3>
        <div className="fines-modal__field">
          <label className="fines-modal__label" htmlFor={`${fieldId}-amount`}>{t('economyBonus.amount')}</label>
          <input
            id={`${fieldId}-amount`}
            className="fines-modal__input"
            type="number"
            inputMode="numeric"
            min={1}
            max={BONUS_MAX_AMOUNT}
            step={1}
            value={amount}
            disabled={busy}
            onChange={(event) => setAmount(event.target.value)}
          />
        </div>
        <div className="fines-modal__field">
          <label className="fines-modal__label" htmlFor={`${fieldId}-reason`}>{t('economyBonus.reason')}</label>
          <textarea
            id={`${fieldId}-reason`}
            className="fines-modal__input"
            rows={2}
            maxLength={BONUS_REASON_MAX_LENGTH}
            value={reason}
            disabled={busy}
            onChange={(event) => setReason(event.target.value)}
          />
          <p className="fines-modal__hint">{t('economyBonus.reasonHint')}</p>
        </div>
        <div className="fines-modal__actions">
          <Button type="submit" loading={busy && confirmRescind === null} disabled={!canIssue || busy}>
            {t('economyBonus.issue', { name: player.name })}
          </Button>
        </div>
      </form>

      <section className="fines-modal__history" aria-labelledby={`${fieldId}-history`}>
        <h3 id={`${fieldId}-history`} className="fines-modal__heading">{t('economyBonus.history')}</h3>
        {bonuses.length === 0 ? (
          <p className="fines-modal__muted">{t('economyBonus.noBonuses')}</p>
        ) : (
          <ul className="fines-modal__list">
            {bonuses.map((bonus) => {
              const isRescinded = rescinded.has(bonus.entryId);
              return (
                <li key={bonus.entryId} className="fines-modal__entry">
                  <span className="fines-modal__entry-head">
                    <strong>{money(bonus.amount)}</strong>
                    <span className="fines-modal__muted">{formatInstant(bonus.createdAt, i18n.language)}</span>
                    {isRescinded && <Badge>{t('economyBonus.rescindedBadge')}</Badge>}
                  </span>
                  {bonus.note && <span className="fines-modal__note">{bonus.note}</span>}
                  {!isRescinded && confirmRescind !== bonus.entryId && (
                    <Button variant="ghost" size="sm" disabled={busy} onClick={() => setConfirmRescind(bonus.entryId)}>
                      {t('economyBonus.rescind')}
                    </Button>
                  )}
                  {confirmRescind === bonus.entryId && (
                    <span className="fines-modal__confirm">
                      <span>{t('economyBonus.rescindConfirm', { amount: money(bonus.amount) })}</span>
                      <Button variant="ghost" size="sm" disabled={busy} onClick={() => setConfirmRescind(null)}>
                        {t('common.cancel', 'Cancel')}
                      </Button>
                      <Button size="sm" variant="danger" loading={busy} onClick={() => void rescind(bonus.entryId)}>
                        {t('economyBonus.rescindYes')}
                      </Button>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {nextCursor && (
          <Button variant="secondary" size="sm" loading={loadingMore} onClick={() => void loadMore()}>
            {t('economyFines.loadMore')}
          </Button>
        )}
      </section>
    </div>
  );
}

export interface PlayerBonusModalProps {
  /** The player to pay. The dialog is closed while this is null. */
  player: BonusPlayer | null;
  onClose: () => void;
  /** Called after a bonus or a rescind, so the page behind can refresh balances. */
  onChanged?: () => void;
}

/** GM bonuses for one player: pay a bonus with a reason, and see and take back past ones. */
export default function PlayerBonusModal({ player, onClose, onChanged }: PlayerBonusModalProps) {
  const { t } = useTranslation();
  return (
    <Modal
      open={player !== null}
      onClose={onClose}
      title={t('economyBonus.title', { name: player?.name ?? '' })}
    >
      {player && <BonusBody key={player.playerId} player={player} onChanged={onChanged} />}
    </Modal>
  );
}
