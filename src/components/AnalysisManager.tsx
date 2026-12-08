import React, { useState, useEffect, useRef } from 'react';
import { useAppStore } from '../store/useAppStore';
import { auth, db } from '../firebase/config';
import { UI_TEXT } from '../lib/i18n';
import {
  doc,
  setDoc,
  getDoc,
  collection,
  query,
  where,
  getDocs,
  deleteDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { signInWithPopup, GoogleAuthProvider, signOut } from 'firebase/auth';
import { Cloud, Copy, Check, Download, Upload, Trash2, LogIn, LogOut } from 'lucide-react';

export function AnalysisManager() {
  const [user, setUser] = useState(auth.currentUser);
  const datasets = useAppStore((s) => s.datasets);
  const setDatasets = useAppStore((s) => s.setDatasets);
  const lang = useAppStore((s) => s.lang);
  const pushToast = useAppStore((s) => s.pushToast);
  const t = UI_TEXT[lang];

  const [title, setTitle] = useState(lang === 'fr' ? 'Mon analyse climatique' : 'My Climate Analysis');
  const [description, setDescription] = useState('');
  const [savedAnalyses, setSavedAnalyses] = useState<any[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [shareLink, setShareLink] = useState('');
  const [copied, setCopied] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const sessionFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const unsub = auth.onAuthStateChanged((u) => {
      setUser(u);
      if (u) {
        fetchAnalyses(u.uid);
      } else {
        setSavedAnalyses([]);
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sharedId = params.get('analysisId');
    if (sharedId) {
      loadSharedAnalysis(sharedId);
    }
  }, []);

  const login = async () => {
    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
      pushToast('success', lang === 'fr' ? 'Connecté avec Google.' : 'Signed in with Google.');
    } catch (e: any) {
      console.error(e);
      pushToast('error', lang === 'fr' ? 'Connexion annulée ou échouée.' : 'Sign-in cancelled or failed.');
    }
  };

  const fetchAnalyses = async (uid: string) => {
    try {
      const q = query(collection(db, 'analyses'), where('userId', '==', uid));
      const snap = await getDocs(q);
      const data = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      setSavedAnalyses(data);
    } catch (e: any) {
      console.error('Firestore LIST error:', e);
    }
  };

  const loadSharedAnalysis = async (id: string) => {
    try {
      const docRef = doc(db, 'analyses', id);
      const snapshot = await getDoc(docRef);
      if (snapshot.exists()) {
        const data = snapshot.data();
        setTitle(data.title || 'Shared Analysis');
        setDescription(data.description || '');

        const loadedDatasets = (data.datasets || []).map((ds: any) => ({
          ...ds,
          id: crypto.randomUUID(),
          isLoading: false,
          fetchedData: undefined,
        }));

        setDatasets(loadedDatasets);
        pushToast(
          'success',
          lang === 'fr'
            ? `Analyse « ${data.title} » chargée (${loadedDatasets.length} position(s)).`
            : `Loaded "${data.title}" (${loadedDatasets.length} position(s)).`
        );
      } else {
        pushToast('error', lang === 'fr' ? 'Analyse partagée introuvable.' : 'Shared analysis not found.');
      }
    } catch (e: any) {
      console.error('Firestore GET error:', e);
      pushToast('error', lang === 'fr' ? 'Impossible de charger l’analyse partagée.' : 'Could not load shared analysis.');
    }
  };

  const handleSave = async () => {
    if (!user) {
      pushToast('info', lang === 'fr' ? 'Connectez-vous avec Google pour sauvegarder dans le cloud.' : 'Sign in with Google to save to the cloud.');
      return;
    }
    if (datasets.length === 0) {
      pushToast('error', lang === 'fr' ? 'Ajoutez au moins une position avant de sauvegarder.' : 'Add at least one position first.');
      return;
    }

    setIsSaving(true);
    const id = crypto.randomUUID();
    const cleanDatasets = datasets.map((ds) => ({
      id: ds.id,
      name: ds.name,
      location: { lat: ds.location.lat, lng: ds.location.lng },
      bbox: ds.bbox || null,
      isPolygon: Boolean(ds.isPolygon),
      variables: ds.variables,
      startDate: ds.startDate,
      endDate: ds.endDate,
    }));

    const dataToSave = {
      userId: user.uid,
      title: title.trim() || 'Climate Analysis',
      description: description.trim(),
      datasets: cleanDatasets,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'analyses', id), dataToSave);
      const url = `${window.location.origin}/?analysisId=${id}`;
      setShareLink(url);
      await fetchAnalyses(user.uid);
      pushToast('success', lang === 'fr' ? 'Analyse sauvegardée ! Lien de partage prêt.' : 'Analysis saved! Share link ready.');
    } catch (e: any) {
      console.error('Firestore SAVE error:', e);
      pushToast('error', lang === 'fr' ? `Erreur de sauvegarde Cloud : ${e.message}` : `Cloud save error: ${e.message}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'analyses', id));
      setConfirmDeleteId(null);
      if (user) await fetchAnalyses(user.uid);
      pushToast('info', lang === 'fr' ? 'Analyse supprimée.' : 'Analysis deleted.');
    } catch (e: any) {
      console.error('Firestore DELETE error:', e);
      pushToast('error', lang === 'fr' ? 'Impossible de supprimer l’analyse.' : 'Could not delete analysis.');
    }
  };

  const handleCopyLink = async () => {
    if (!shareLink) return;
    try {
      await navigator.clipboard.writeText(shareLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      pushToast('success', lang === 'fr' ? 'Lien copié dans le presse-papiers.' : 'Link copied to clipboard.');
    } catch {
      pushToast('info', shareLink);
    }
  };

  // Offline local JSON session backup & restore
  const handleExportSessionJson = () => {
    if (datasets.length === 0) return;
    const payload = {
      app: 'OCAT',
      version: 2,
      title,
      description,
      exportedAt: new Date().toISOString(),
      datasets: datasets.map(({ fetchedData: _fd, isLoading: _il, error: _err, ...rest }) => rest),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `OCAT_Session_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('success', lang === 'fr' ? 'Session sauvegardée en JSON.' : 'Session exported as JSON.');
  };

  const handleImportSessionJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed.datasets)) throw new Error('Invalid session file');
      setTitle(parsed.title || title);
      setDescription(parsed.description || '');
      setDatasets(
        parsed.datasets.map((d: any) => ({
          ...d,
          id: crypto.randomUUID(),
          isLoading: false,
          fetchedData: undefined,
        }))
      );
      pushToast('success', lang === 'fr' ? 'Session restaurée !' : 'Session restored!');
    } catch {
      pushToast('error', lang === 'fr' ? 'Fichier de session JSON invalide.' : 'Invalid JSON session file.');
    } finally {
      if (sessionFileRef.current) sessionFileRef.current.value = '';
    }
  };

  return (
    <section className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <Cloud className="w-4 h-4 text-red-600 dark:text-red-500" />
          {t.cloudSection}
        </h2>
        {!user ? (
          <button
            type="button"
            onClick={login}
            className="text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-red-600 dark:hover:text-red-400 flex items-center gap-1 whitespace-nowrap"
          >
            <LogIn className="w-3.5 h-3.5" />
            {t.signIn}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => signOut(auth)}
            className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white flex items-center gap-1 whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            {t.signOut}
          </button>
        )}
      </div>

      <div className="space-y-2.5">
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t.analysisTitle}
          className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
        />

        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={t.analysisDesc}
          rows={2}
          className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 resize-none"
        />

        <button
          type="button"
          onClick={handleSave}
          disabled={!user || isSaving || datasets.length === 0}
          className="w-full py-2 px-3 text-xs font-semibold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-40 rounded-md transition-colors"
        >
          {isSaving ? t.saving : t.saveShare}
        </button>

        {shareLink && (
          <div className="p-2.5 rounded-md bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-600 dark:text-slate-300">
              <span>{lang === 'fr' ? 'Lien partageable' : 'Shareable Link'}</span>
              <button
                type="button"
                onClick={handleCopyLink}
                className="text-red-600 dark:text-red-400 hover:underline flex items-center gap-1"
              >
                {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {t.copyLink}
              </button>
            </div>
            <input
              type="text"
              readOnly
              value={shareLink}
              onClick={(e) => e.currentTarget.select()}
              className="w-full text-[11px] font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-2 py-1 text-slate-700 dark:text-slate-200"
            />
          </div>
        )}

        {/* Offline JSON session backup */}
        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            disabled={datasets.length === 0}
            onClick={handleExportSessionJson}
            className="py-1.5 px-2 text-[11px] font-medium border border-slate-200 dark:border-slate-700 rounded-md text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 flex items-center justify-center gap-1"
          >
            <Download className="w-3 h-3" />
            {t.exportSession}
          </button>
          <button
            type="button"
            onClick={() => sessionFileRef.current?.click()}
            className="py-1.5 px-2 text-[11px] font-medium border border-slate-200 dark:border-slate-700 rounded-md text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-1"
          >
            <Upload className="w-3 h-3" />
            {t.importSession}
          </button>
          <input
            ref={sessionFileRef}
            type="file"
            accept=".json"
            onChange={handleImportSessionJson}
            className="hidden"
          />
        </div>
      </div>

      {/* Saved Cloud Analyses List */}
      {user && savedAnalyses.length > 0 && (
        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">{t.savedList}</div>
          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {savedAnalyses.map((an) => (
              <div
                key={an.id}
                className="p-2.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 text-xs space-y-1"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="font-medium text-slate-900 dark:text-slate-100 truncate">{an.title}</div>
                  {confirmDeleteId === an.id ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleDelete(an.id)}
                        className="text-[11px] font-semibold text-red-600 hover:underline"
                      >
                        {lang === 'fr' ? 'Confirmer' : 'Confirm'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="text-[11px] text-slate-400 hover:text-slate-600"
                      >
                        ✕
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(an.id)}
                      className="text-slate-400 hover:text-red-600 transition-colors shrink-0"
                      title={t.delete}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="font-mono tabular-nums">{an.datasets?.length || 0} pos.</span>
                  <button
                    type="button"
                    onClick={() => loadSharedAnalysis(an.id)}
                    className="font-medium text-red-600 dark:text-red-400 hover:underline"
                  >
                    {t.load}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
