import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { AppLayout } from '@/components/app-layout'
import { Conversation, NewChat } from '@/pages/chat'
import { DiagnosticsPage } from '@/pages/diagnostics'
import { MemoryPage } from '@/pages/memory'
import { SkillsPage } from '@/pages/skills'
import { TasksPage } from '@/pages/tasks'
import { RequireConnection, SetupPage } from '@/pages/setup'
import { EmptyPage } from '@/components/page-content'
import { RunsContext, useRunController } from '@/hooks/use-hermes-runs'

export default function App() {
  const runs = useRunController()
  return (
    <RunsContext value={runs}>
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <Routes>
          <Route path="setup" element={<SetupPage />} />
          <Route element={<RequireConnection />}>
            <Route element={<AppLayout />}>
              <Route index element={<NewChat />} />
              <Route path="c/:id" element={<Conversation />} />
              <Route path="skills" element={<SkillsPage />} />
              <Route path="memory" element={<MemoryPage />} />
              <Route path="tasks" element={<TasksPage />} />
              <Route path="diagnostics" element={<DiagnosticsPage />} />
              <Route path="*" element={<EmptyPage title="Page not found" />} />
            </Route>
          </Route>
        </Routes>
      </BrowserRouter>
    </RunsContext>
  )
}
