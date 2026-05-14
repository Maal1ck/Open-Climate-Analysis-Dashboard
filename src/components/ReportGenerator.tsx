import React, { useState, useRef } from 'react';
import { useAppStore } from '../store/useAppStore';
import Markdown from 'react-markdown';
import { ChartViewer } from './ChartViewer';

export function ReportGenerator() {
  const datasets = useAppStore(state => state.datasets);
  const [reportText, setReportText] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);
  const [prompt, setPrompt] = useState('');
  const reportRef = useRef<HTMLDivElement>(null);

  const handleGenerate = async () => {
    if (datasets.length === 0) {
      alert("Please add at least one dataset.");
      return;
    }
    
    setIsLoading(true);
    try {
      const summarizedData = datasets.map(ds => ({
        name: ds.name,
        location: ds.location,
        variables: ds.variables,
        dateRange: `${ds.startDate} to ${ds.endDate}`,
        dataSnapshot: ds.fetchedData ? Object.keys(ds.fetchedData.variables).reduce((acc, v) => {
          const arr = ds.fetchedData!.variables[v];
          const timeArr = ds.fetchedData!.time;
          
          // Group by month
          const monthlyData = Array(12).fill(0).map(() => ({ sum: 0, count: 0, avg: 0 }));
          
          arr.forEach((val, idx) => {
             if (val !== null && val !== -999) {
                 const t = timeArr[idx];
                 if (t) {
                   const pieces = t.split('-');
                   if (pieces.length >= 2) {
                      const monthIdx = parseInt(pieces[1]) - 1;
                      monthlyData[monthIdx].sum += val;
                      monthlyData[monthIdx].count += 1;
                   }
                 }
             }
          });
          
          acc[v] = {
            monthlyAverages: monthlyData.map(m => m.count > 0 ? Number((m.sum / m.count).toFixed(2)) : null),
            overallMin: Math.min(...arr.filter(x => x !== null && x !== -999)),
            overallMax: Math.max(...arr.filter(x => x !== null && x !== -999))
          };
          return acc;
        }, {} as Record<string, any>) : "Data pending"
      }));

      const response = await fetch('/api/generate-report', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          params: { datasets: datasets.length },
          climaticData: summarizedData,
          prompt
        })
      });

      if (!response.ok) {
        let errData;
        try {
          errData = await response.json();
        } catch {
          throw new Error("Failed to generate report from server.");
        }
        
        let msg = errData.error || "Failed to generate report";
        
        // Handle Gemini API key error gracefully
        if (msg.includes("API key not valid") || msg.includes("API_KEY_INVALID")) {
          msg = "API Key error. Please configure a valid Gemini API Key in the Settings > Secrets panel.";
        }
        throw new Error(msg);
      }
      
      const data = await response.json();
      setReportText(data.result);
    } catch (e: any) {
      console.error(e);
      alert("Error: " + e.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-6 max-w-[1200px] mx-auto min-h-[500px]">
      <div className="flex justify-between items-start print:hidden">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">AI-Generated Climatic Report</h2>
          <p className="text-sm text-slate-600 mt-1">
            Generate a comprehensive climatic summary and analysis from your currently active datasets using Gemini.
          </p>
        </div>
        {reportText && (
          <button 
            onClick={handlePrint}
            className="px-4 py-2 bg-slate-900 text-white rounded-md text-sm font-medium hover:bg-slate-800 transition-colors shadow-sm"
          >
            Print / Save to PDF
          </button>
        )}
      </div>

      <div className="space-y-4 print:hidden">
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Custom Prompt / Focus Area (Optional)</label>
          <input 
            type="text" 
            placeholder="e.g. Focus on agricultural viability for wheat..."
            value={prompt} 
            onChange={e => setPrompt(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        
        <button 
          onClick={handleGenerate}
          disabled={isLoading || datasets.length === 0}
          className="bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white font-medium py-2 px-6 rounded-md transition-colors flex items-center gap-2"
        >
          {isLoading ? (
             <>
               <svg className="animate-spin h-5 w-5 text-white" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
               </svg>
               Generating...
             </>
          ) : 'Generate Report'}
        </button>
      </div>

      {reportText && (
        <div ref={reportRef} className="mt-8 border-t border-slate-200 pt-8 print:border-0 print:mt-0 print:pt-0">
          <div className="text-center print:block hidden mb-8">
            <h1 className="text-2xl font-bold text-slate-900">Climatic Analysis Report</h1>
            <p className="text-slate-500 mt-2">Generated dynamically using Open Climate Analysis Toolkit & AI</p>
          </div>
          
          <div className="prose prose-slate max-w-none text-sm leading-relaxed prose-headings:font-semibold prose-a:text-blue-600">
            <Markdown>{reportText}</Markdown>
          </div>
          
          <div className="mt-12 pt-8 border-t border-slate-200 page-break-before-always">
            <h3 className="text-lg font-bold text-slate-900 mb-6 print:block hidden">Supporting Charts</h3>
            <ChartViewer />
          </div>
        </div>
      )}
    </div>
  );
}
