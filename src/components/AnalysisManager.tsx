import React, { useState, useEffect } from 'react';
import { useAppStore } from '../store/useAppStore';
import { auth, db } from '../firebase/config';
import { handleFirestoreError, OperationType } from '../firebase/utils';
import { doc, setDoc, getDoc, collection, query, where, getDocs, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { signInWithPopup, GoogleAuthProvider, signOut } from 'firebase/auth';

export function AnalysisManager() {
  const [user, setUser] = useState(auth.currentUser);
  const datasets = useAppStore(state => state.datasets);
  const setDatasets = useAppStore(state => state.setDatasets);
  const addDataset = useAppStore(state => state.addDataset);
  
  const [title, setTitle] = useState('My Climate Analysis');
  const [description, setDescription] = useState('');
  const [savedAnalyses, setSavedAnalyses] = useState<any[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [shareLink, setShareLink] = useState('');

  // Handle Auth state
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

  // Parse share link on load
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
    } catch (e) {
      console.error(e);
    }
  };

  const fetchAnalyses = async (uid: string) => {
    try {
      const q = query(collection(db, 'analyses'), where('userId', '==', uid));
      const snap = await getDocs(q);
      const data = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setSavedAnalyses(data);
    } catch (e) {
      handleFirestoreError(e, OperationType.LIST, 'analyses');
    }
  };

  const loadSharedAnalysis = async (id: string) => {
    try {
      const docRef = doc(db, 'analyses', id);
      const snapshot = await getDoc(docRef);
      if (snapshot.exists()) {
        const data = snapshot.data();
        setTitle(data.title);
        setDescription(data.description);
        
        let loadedDatasets = data.datasets || [];
        // Add unique IDs to loaded datasets
        loadedDatasets = loadedDatasets.map((ds: any) => ({
          ...ds,
          id: crypto.randomUUID()
        }));
        
        setDatasets(loadedDatasets);
      } else {
        alert("Shared analysis not found.");
      }
    } catch (e) {
      handleFirestoreError(e, OperationType.GET, `analyses/${id}`);
    }
  };

  const handleSave = async () => {
    if (!user) return alert("Please log in to save analysis.");
    if (datasets.length === 0) return alert("Add at least one dataset to save.");
    
    setIsSaving(true);
    const id = crypto.randomUUID();
    const cleanDatasets = datasets.map(ds => {
      // Strip fetched data before saving to keep it lightweight
      const { fetchedData, isLoading, error, color, bbox, isPolygon, ...rest } = ds;
      return { 
        ...rest, 
        bbox: bbox || null, 
        isPolygon: isPolygon || false 
      };
    });

    const dataToSave = {
      userId: user.uid,
      title,
      description,
      datasets: cleanDatasets,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };

    try {
      console.log("Payload being saved to Firestore:", dataToSave);
      await setDoc(doc(db, 'analyses', id), dataToSave);
      setShareLink(`${window.location.origin}/?analysisId=${id}`);
      fetchAnalyses(user.uid);
      setIsSaving(false);
      alert("Analysis saved successfully!");
    } catch (e) {
      setIsSaving(false);
      handleFirestoreError(e, OperationType.CREATE, `analyses/${id}`);
    }
  };

  const handleDelete = async (id: string) => {
    if(!confirm("Are you sure you want to delete this analysis?")) return;
    try {
       await deleteDoc(doc(db, 'analyses', id));
       fetchAnalyses(user!.uid);
    } catch (e) {
       handleFirestoreError(e, OperationType.DELETE, `analyses/${id}`);
    }
  }

  return (
    <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-6 lg:max-h-[850px] overflow-y-auto">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold tracking-tight text-slate-900">Analysis Details</h2>
        {!user ? (
          <button onClick={login} className="text-sm bg-slate-900 text-white px-3 py-1.5 rounded-md hover:bg-slate-800 transition-colors">
            Sign In with Google
          </button>
        ) : (
          <button onClick={() => signOut(auth)} className="text-sm text-slate-500 hover:text-slate-800 underline">
            Sign Out
          </button>
        )}
      </div>

      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Title</label>
          <input 
            type="text" 
            value={title} 
            onChange={e => setTitle(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
          />
        </div>
        
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Description</label>
          <textarea 
            value={description} 
            onChange={e => setDescription(e.target.value)}
            rows={3}
            className="w-full px-3 py-2 border border-slate-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 resize-none"
          />
        </div>

        <button 
          onClick={handleSave} 
          disabled={!user || isSaving || datasets.length === 0}
          className="w-full bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-medium py-2 px-4 rounded-md transition-colors"
        >
          {isSaving ? 'Saving...' : 'Save & Share Analysis'}
        </button>

        {shareLink && (
          <div className="bg-blue-50 border border-blue-100 p-3 rounded-md">
            <p className="text-sm font-medium text-blue-900 mb-1">Shareable Link:</p>
            <input 
              type="text" 
              readOnly 
              value={shareLink} 
              className="w-full bg-white border border-blue-200 text-xs px-2 py-1 rounded" 
              onClick={e => e.currentTarget.select()}
            />
          </div>
        )}
      </div>

      {user && savedAnalyses.length > 0 && (
        <div className="pt-6 border-t border-slate-100">
          <h3 className="text-sm font-semibold text-slate-900 mb-3 uppercase tracking-wider text-xs">My Saved Analyses</h3>
          <div className="space-y-2">
            {savedAnalyses.map(an => (
              <div key={an.id} className="flex flex-col group p-3 bg-slate-50 border border-slate-200 rounded-md shadow-sm text-sm hover:shadow-md transition-shadow">
                <div className="flex justify-between items-start mb-1">
                  <div className="font-medium text-blue-700 flex-1">{an.title}</div>
                  <button onClick={() => handleDelete(an.id)} className="text-red-400 hover:text-red-600 opacity-0 group-hover:opacity-100 transition-opacity">Delete</button>
                </div>
                <div className="text-slate-500 text-xs line-clamp-1 mb-2">{an.description}</div>
                <div className="flex justify-between items-center mt-auto">
                    <span className="text-xs text-slate-400">{an.datasets?.length || 0} datasets</span>
                    <button 
                      onClick={() => {
                        window.location.href = `/?analysisId=${an.id}`;
                      }} 
                      className="text-xs bg-white border border-slate-300 px-2 py-1 rounded hover:bg-slate-50"
                    >
                        Load
                    </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
