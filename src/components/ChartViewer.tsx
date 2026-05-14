import React, { useEffect, useMemo, useState, useRef } from 'react';
import { useAppStore } from '../store/useAppStore';
import { fetchClimateData, CLIMATE_VARIABLES } from '../services/nasaPower';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ComposedChart, Bar } from 'recharts';
import { AggregationUnit, AggregationType, aggregateData, determineKoppen } from '../lib/climateUtils';
import * as htmlToImage from 'html-to-image';

export function ChartViewer() {
  const datasets = useAppStore(state => state.datasets);
  const updateDataset = useAppStore(state => state.updateDataset);
  
  const [activeVar, setActiveVar] = useState<string>(CLIMATE_VARIABLES[0].id);
  const [aggUnit, setAggUnit] = useState<AggregationUnit>('monthly');
  const [aggType, setAggType] = useState<AggregationType>('mean');
  const [viewMode, setViewMode] = useState<'Standard' | 'Ombrothermic'>('Standard');
  
  const chartContainerRef = useRef<HTMLDivElement>(null);

  const exportDiagram = async () => {
    if (!chartContainerRef.current) return;
    try {
      const dataUrl = await htmlToImage.toPng(chartContainerRef.current, { backgroundColor: '#ffffff' });
      const link = document.createElement('a');
      link.download = `climate_analysis_${Date.now()}.png`;
      link.href = dataUrl;
      link.click();
    } catch (e) {
      console.error(e);
      alert("Failed to export diagram.");
    }
  };

  const exportCSV = () => {
    if (chartData.length === 0) {
      alert("No data available to export.");
      return;
    }

    const variableInfo = CLIMATE_VARIABLES.find(v => v.id === activeVar);
    const varName = variableInfo ? `${variableInfo.id}_${variableInfo.label}` : activeVar;
    
    const headers = ['Date', ...datasets.map(ds => `"${ds.name.replace(/"/g, '""')}"`)];
    
    const rows = chartData.map(row => {
      const csvRow = [row.date];
      datasets.forEach(ds => {
        csvRow.push(row[ds.id] !== undefined && row[ds.id] !== null ? row[ds.id] : '');
      });
      return csvRow.join(',');
    });
    
    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(','), ...rows].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `climate_data_${varName}_${aggUnit}_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  useEffect(() => {
    datasets.forEach(async (ds) => {
      if (!ds.fetchedData && !ds.isLoading) {
        updateDataset(ds.id, { isLoading: true });
        try {
          const data = await fetchClimateData(ds.location, ds.variables, ds.startDate, ds.endDate, ds.bbox);
          updateDataset(ds.id, { fetchedData: data, isLoading: false });
        } catch (err) {
          updateDataset(ds.id, { error: 'Failed to fetch', isLoading: false });
        }
      }
    });
  }, [datasets, updateDataset]);

  const chartData = useMemo(() => {
    const merged: Record<string, any> = {};
    
    datasets.forEach(ds => {
      if (!ds.fetchedData || ds.isLoading) return;
      const dataVar = ds.fetchedData.variables[activeVar];
      if (!dataVar) return;
      
      const aggregated = aggregateData(ds.fetchedData.time, dataVar, aggUnit, aggType);
      
      aggregated.forEach(item => {
        if (!merged[item.date]) merged[item.date] = { date: item.date };
        merged[item.date][ds.id] = item.value !== null ? Number(item.value.toFixed(2)) : null;
      });
    });
    
    return Object.values(merged).sort((a, b) => a.date.localeCompare(b.date));
  }, [datasets, activeVar, aggUnit, aggType]);

  const ombroData = useMemo(() => {
    const data: Record<string, any[]> = {};
    datasets.forEach(ds => {
      if (!ds.fetchedData || ds.isLoading) return;
      
      const t2m = ds.fetchedData.variables['T2M'];
      const prec = ds.fetchedData.variables['PRECTOTCORR'];
      
      if (t2m && prec) {
        const monT2M = aggregateData(ds.fetchedData.time, t2m, 'monthly', 'mean');
        const monPrec = aggregateData(ds.fetchedData.time, prec, 'monthly', 'sum');
        
        const tempSumByMonth = Array(12).fill(0);
        const tempCountByMonth = Array(12).fill(0);
        monT2M.forEach(item => {
          if (item.value !== null) {
            const mIdx = parseInt(item.date.split('-')[1]) - 1;
            tempSumByMonth[mIdx] += item.value;
            tempCountByMonth[mIdx] += 1;
          }
        });

        const precSumByMonth = Array(12).fill(0);
        const precCountByMonth = Array(12).fill(0);
        monPrec.forEach(item => {
          if (item.value !== null) {
            const mIdx = parseInt(item.date.split('-')[1]) - 1;
            precSumByMonth[mIdx] += item.value;
            precCountByMonth[mIdx] += 1;
          }
        });
        
        const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        
        data[ds.id] = months.map((m, i) => ({
          month: m,
          temp: tempCountByMonth[i] > 0 ? Number((tempSumByMonth[i] / tempCountByMonth[i]).toFixed(1)) : 0,
          prec: precCountByMonth[i] > 0 ? Number((precSumByMonth[i] / precCountByMonth[i]).toFixed(1)) : 0,
        }));
      }
    });
    return data;
  }, [datasets]);

  const koppenClasses = useMemo(() => {
    const classes: Record<string, string> = {};
    datasets.forEach(ds => {
      if (!ds.fetchedData || ds.isLoading) return;
      
      const t2m = ds.fetchedData.variables['T2M'];
      const prec = ds.fetchedData.variables['PRECTOTCORR'];
      
      if (t2m && prec) {
        const monT2M = aggregateData(ds.fetchedData.time, t2m, 'monthly', 'mean');
        const monPrec = aggregateData(ds.fetchedData.time, prec, 'monthly', 'sum');
        
        // We might have more than 12 months, let's average the monthly values across all years
        const tempByMonth: number[] = Array(12).fill(0);
        const precByMonth: number[] = Array(12).fill(0);
        const countByMonth: number[] = Array(12).fill(0);

        monT2M.forEach(item => {
          if (item.value !== null) {
            const mIdx = parseInt(item.date.split('-')[1]) - 1;
            tempByMonth[mIdx] += item.value;
            countByMonth[mIdx] += 1;
          }
        });

        const precipCountByMonth: number[] = Array(12).fill(0);
        monPrec.forEach(item => {
          if (item.value !== null) {
            const mIdx = parseInt(item.date.split('-')[1]) - 1;
            precByMonth[mIdx] += item.value;
            precipCountByMonth[mIdx] += 1;
          }
        });

        const avg12T = tempByMonth.map((t, i) => countByMonth[i] > 0 ? t / countByMonth[i] : 0);
        const avg12P = precByMonth.map((p, i) => precipCountByMonth[i] > 0 ? p / precipCountByMonth[i] : 0);
        
        classes[ds.id] = determineKoppen(avg12T, avg12P);
      }
    });
    return classes;
  }, [datasets]);

  if (datasets.length === 0) {
    return (
      <div className="flex h-[400px] items-center justify-center bg-slate-50 border border-dashed border-slate-300 rounded-xl">
        <p className="text-slate-500 font-medium">No datasets available. Please add one from the Map tab.</p>
      </div>
    );
  }

  const variableInfo = CLIMATE_VARIABLES.find(v => v.id === activeVar);
  const colors = ['#2563eb', '#dc2626', '#16a34a', '#d97706', '#9333ea'];

  return (
    <div className="space-y-6">
      <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-6" ref={chartContainerRef}>
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">Climate Data Comparison</h2>
          <div className="flex flex-wrap gap-3">
             <div className="flex bg-slate-100 p-1 rounded-md border border-slate-200">
               <button 
                 onClick={() => setViewMode('Standard')}
                 className={`px-3 py-1 text-sm rounded ${viewMode === 'Standard' ? 'bg-white shadow-sm text-slate-900 font-medium' : 'text-slate-500 hover:text-slate-700'}`}
               >
                 Standard
               </button>
               <button 
                 onClick={() => setViewMode('Ombrothermic')}
                 className={`px-3 py-1 text-sm rounded ${viewMode === 'Ombrothermic' ? 'bg-white shadow-sm text-slate-900 font-medium' : 'text-slate-500 hover:text-slate-700'}`}
               >
                 Ombrothermic
               </button>
             </div>
             <button 
                onClick={exportDiagram}
                className="px-3 py-1 text-sm font-medium rounded bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 transition-colors flex items-center gap-2"
             >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
                Export Diagram
             </button>
             <button 
                onClick={exportCSV}
                className="px-3 py-1 text-sm font-medium rounded bg-green-50 text-green-700 border border-green-200 hover:bg-green-100 transition-colors flex items-center gap-2"
             >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                Export CSV
             </button>
          </div>
        </div>
        
        {viewMode === 'Standard' ? (
          <>
            <div className="flex flex-wrap gap-3">
              <select 
                className="border border-slate-300 rounded-md px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-slate-50"
                value={activeVar}
                onChange={e => {
                  setActiveVar(e.target.value);
                  // default agg
                  const vari = CLIMATE_VARIABLES.find(v => v.id === e.target.value);
                  if (vari && vari.defaultAgg) setAggType(vari.defaultAgg as AggregationType);
                }}
              >
                {CLIMATE_VARIABLES.map(v => (
                  <option key={v.id} value={v.id}>{v.label} ({v.id})</option>
                ))}
              </select>
              
              <select 
                className="border border-slate-300 rounded-md px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-slate-50"
                value={aggUnit}
                onChange={e => setAggUnit(e.target.value as AggregationUnit)}
              >
                <option value="daily">Daily</option>
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
              </select>

              <select 
                className="border border-slate-300 rounded-md px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-slate-50"
                value={aggType}
                onChange={e => setAggType(e.target.value as AggregationType)}
              >
                <option value="mean">Mean</option>
                <option value="median">Median</option>
                <option value="sum">Sum</option>
                <option value="max">Max</option>
                <option value="min">Min</option>
              </select>
            </div>
          
            <div className="h-[450px] w-full mt-4">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 10, right: 30, left: 10, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                  <XAxis 
                    dataKey="date" 
                    tick={{ fontSize: 12, fill: '#64748B' }}
                    tickMargin={10}
                    minTickGap={30}
                  />
                  <YAxis 
                    tick={{ fontSize: 12, fill: '#64748B' }} 
                    label={{ value: variableInfo?.unit, angle: -90, position: 'insideLeft', style: { textAnchor: 'middle', fill: '#64748B', fontSize: 12 } }}
                  />
                  <Tooltip
                    contentStyle={{ borderRadius: '8px', border: '1px solid #E2E8F0', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                  />
                  <Legend wrapperStyle={{ paddingTop: '20px' }} />
                  {datasets.map((ds, i) => (
                    <Line 
                      key={ds.id}
                      type="monotone"
                      dataKey={ds.id}
                      name={ds.name}
                      stroke={colors[i % colors.length]}
                      strokeWidth={2}
                      dot={chartData.length < 50}
                      activeDot={{ r: 6 }}
                      connectNulls
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            {datasets.map((ds, i) => {
              if (ds.isLoading || !ombroData[ds.id]) return (
                 <div key={ds.id} className="h-[300px] flex items-center justify-center bg-slate-50 border border-slate-200 rounded-lg">
                   <div className="text-slate-400 font-medium">Loading {ds.name}...</div>
                 </div>
              );
              return (
                 <div key={ds.id} className="h-[350px] w-full bg-slate-50 p-4 border border-slate-200 rounded-lg">
                    <h3 className="text-center font-semibold text-slate-800 mb-4">{ds.name} - Ombrothermic</h3>
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={ombroData[ds.id]} margin={{ top: 10, right: 10, left: 0, bottom: 20 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                        <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748B' }} />
                        <YAxis yAxisId="left" orientation="left" stroke="#ef4444" 
                           tick={{ fontSize: 12 }} 
                           label={{ value: 'Temp (°C)', angle: -90, position: 'insideLeft', style: { fill: '#ef4444' } }}
                           domain={[-10, 50]}
                        />
                        <YAxis yAxisId="right" orientation="right" stroke="#3b82f6" 
                           tick={{ fontSize: 12 }} 
                           label={{ value: 'Precip (mm)', angle: 90, position: 'insideRight', style: { fill: '#3b82f6' } }}
                           domain={[-20, 100]} // 10 degree = 20mm scale sync (0-50 C = 0-100 mm relative shift)
                        />
                        <Tooltip />
                        <Legend />
                        <Bar yAxisId="right" dataKey="prec" name="Precipitation" fill="#3b82f6" fillOpacity={0.6} />
                        <Line yAxisId="left" type="monotone" dataKey="temp" name="Temperature" stroke="#ef4444" strokeWidth={3} dot={{ r: 4 }} />
                      </ComposedChart>
                    </ResponsiveContainer>
                 </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {datasets.map(ds => (
          <div key={ds.id} className="bg-white p-5 border border-slate-200 rounded-xl shadow-sm space-y-3 relative overflow-hidden">
            <div className="absolute top-0 left-0 w-1 h-full" style={{ backgroundColor: colors[datasets.findIndex(d => d.id === ds.id) % colors.length] }}></div>
            
            <div className="flex justify-between items-start pl-2">
              <div>
                <h3 className="font-semibold text-slate-800 text-lg">{ds.name}</h3>
                <p className="text-slate-500 text-xs mt-0.5">
                  Lat: {ds.location.lat.toFixed(4)}, Lng: {ds.location.lng.toFixed(4)}
                </p>
                <p className="text-slate-500 text-xs mt-0.5 mb-1 text-indigo-600 font-medium">
                  {ds.isPolygon ? "Regional (Polygon Aggregation)" : "Point Location"}
                </p>
                <p className="text-slate-500 text-xs mt-0.5">
                  {ds.startDate} to {ds.endDate}
                </p>
              </div>
              <button 
                onClick={() => useAppStore.getState().removeDataset(ds.id)}
                className="text-slate-400 hover:bg-red-50 hover:text-red-500 w-8 h-8 flex items-center justify-center rounded-full transition-colors"
                title="Remove dataset"
              >
                &times;
              </button>
            </div>
            
            <div className="pl-2 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-600 font-medium">Köppen-Geiger Class:</span>
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-800">
                  {ds.isLoading ? "Calculating..." : koppenClasses[ds.id] || "Unknown"}
                </span>
              </div>
            </div>
            
            {ds.isLoading && (
              <div className="absolute bottom-0 left-0 w-full h-1 bg-slate-100">
                <div className="h-full bg-blue-500 animate-pulse w-full"></div>
              </div>
            )}
            {ds.error && (
              <div className="pl-2 pt-2 text-xs text-red-600 font-medium">Error: {ds.error}</div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
