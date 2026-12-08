import { useEffect, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  doc,
  where,
} from 'firebase/firestore';
import { Bell, CheckCheck, CircleCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatTimestamp } from '../lib/export';
import { NotificationRecord } from '../types/rbac';

export function NotificationsView() {
  const { firebaseUser, profile } = useAuth();
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!firebaseUser?.uid || !profile) return;

    const q = query(
      collection(db, 'notifications'),
      where('recipientUid', '==', firebaseUser.uid),
      orderBy('createdAt', 'desc'),
      limit(50),
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        setNotifications(snapshot.docs.map((d) => d.data() as NotificationRecord));
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'notifications');
      },
    );

    return () => unsubscribe();
  }, [firebaseUser?.uid, profile]);

  const markAsRead = async (n: NotificationRecord) => {
    if (n.isRead) return;
    try {
      await updateDoc(doc(db, 'notifications', n.id), {
        isRead: true,
        readAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `notifications/${n.id}`);
    }
  };

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <h2 className="font-display text-xl font-bold text-slate-900">
            Status Notifications
          </h2>
          <p className="text-sm text-slate-600">
            Automated alerts delivered when your submitted concerns are reviewed or updated.
          </p>
        </div>
        <div className="text-xs font-medium text-slate-600 tabular-nums">
          {unreadCount} unread updates
        </div>
      </div>

      <div className="bg-white/90 backdrop-blur-md border border-slate-200/80 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-14 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : notifications.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Bell className="w-6 h-6 text-slate-400 mx-auto" />
            <p className="font-display text-base font-semibold text-slate-900">
              No notifications yet
            </p>
            <p className="text-sm text-slate-500">
              When you submit a concern or an officer updates a case status, alerts appear here.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {notifications.map((n) => (
              <div
                key={n.id}
                className={`p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                  n.isRead ? 'bg-white' : 'bg-blue-50/40'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono tabular-nums font-medium text-slate-800">
                      {n.referenceCode}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {formatTimestamp(n.createdAt)}
                    </span>
                    {!n.isRead && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-blue-700">Unread</span>
                      </>
                    )}
                  </div>
                  <p className="text-sm font-semibold text-slate-900">{n.title}</p>
                  <p className="text-sm text-slate-600">{n.message}</p>
                </div>

                {!n.isRead ? (
                  <button
                    type="button"
                    onClick={() => markAsRead(n)}
                    className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-white border border-blue-200 hover:bg-blue-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    Mark Read
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs text-slate-400 whitespace-nowrap shrink-0">
                    <CircleCheck className="w-3.5 h-3.5" />
                    Acknowledged
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
