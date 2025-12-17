import { useState } from 'react';
import { Sidebar } from '../components/Sidebar';
import { MainContent } from '../components/MainContent';
import type { ViewId } from '@/lib/view';

export function HomePage() {
  const [currentFolderId, setCurrentFolderId] = useState<ViewId>('all');
  const [currentFilter, setCurrentFilter] = useState<'all' | 'todo' | 'memo'>('all');

  const handleSelectFolder = (id: ViewId) => {
    setCurrentFolderId(id);
    if (id === 'today' || id === 'week' || id === 'past') setCurrentFilter('todo');
  };

  return (
    <div className="flex h-screen bg-background text-text-primary font-sans antialiased">
        <Sidebar 
            currentFolderId={currentFolderId} 
            onSelectFolder={handleSelectFolder} 
        />
        <MainContent 
            currentFolderId={currentFolderId}
            currentFilter={currentFilter}
            onSetFilter={setCurrentFilter}
        />
    </div>
  );
}
