import { Routes, Route } from 'react-router-dom'
import { AppLayout } from './components/AppLayout'
import { SnapshotRecorder } from './components/SnapshotRecorder'
import { Dashboard } from './pages/Dashboard'
import { QuickAdd } from './pages/QuickAdd'
import { Accounts } from './pages/Accounts'
import { EditAccount } from './pages/EditAccount'
import { Transactions } from './pages/Transactions'
import { EditTransaction } from './pages/EditTransaction'
import { Budgets } from './pages/Budgets'
import { EditBudget } from './pages/EditBudget'
import { Goals } from './pages/Goals'
import { EditGoal } from './pages/EditGoal'
import { Investments } from './pages/Investments'
import { EditHolding } from './pages/EditHolding'
import { ReceiptScan } from './pages/ReceiptScan'
import { Reprioritize } from './pages/Reprioritize'
import { AssistantChat } from './pages/AssistantChat'
import { More } from './pages/More'
import { AddHub } from './pages/AddHub'
import { Income } from './pages/Income'
import { Recurring } from './pages/Recurring'
import { Subscriptions } from './pages/Subscriptions'
import { EditSubscription } from './pages/EditSubscription'
import { SuggestBudgets } from './pages/SuggestBudgets'
import { AddIncome } from './pages/add/AddIncome'
import { AddTransfer } from './pages/add/AddTransfer'
import { AddSubscription } from './pages/add/AddSubscription'
import { AddGoal } from './pages/add/AddGoal'
import { AddBudget } from './pages/add/AddBudget'
import { Summary } from './pages/Summary'
import { Settings } from './pages/Settings'
import { Reports } from './pages/Reports'
import { Analysis } from './pages/Analysis'
import { Household } from './pages/Household'

export default function App() {
  return (
    <div style={{ background: 'var(--bg)', minHeight: '100vh' }}>
      <SnapshotRecorder />
      <AppLayout>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/summary" element={<Summary />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/add" element={<AddHub />} />
          <Route path="/add/expense" element={<QuickAdd />} />
          <Route path="/add/income" element={<AddIncome />} />
          <Route path="/add/transfer" element={<AddTransfer />} />
          <Route path="/add/subscription" element={<AddSubscription />} />
          <Route path="/add/goal" element={<AddGoal />} />
          <Route path="/add/budget" element={<AddBudget />} />
          <Route path="/quick-add" element={<QuickAdd />} />
          <Route path="/accounts" element={<Accounts />} />
          <Route path="/accounts/:id/edit" element={<EditAccount />} />
          <Route path="/transactions" element={<Transactions />} />
          <Route path="/transactions/:id/edit" element={<EditTransaction />} />
          <Route path="/income" element={<Income />} />
          <Route path="/subscriptions" element={<Subscriptions />} />
          <Route path="/subscriptions/:id/edit" element={<EditSubscription />} />
          <Route path="/budgets" element={<Budgets />} />
          <Route path="/budgets/suggest" element={<SuggestBudgets />} />
          <Route path="/budgets/:id/edit" element={<EditBudget />} />
          <Route path="/recurring" element={<Recurring />} />
          <Route path="/goals" element={<Goals />} />
          <Route path="/goals/:id/edit" element={<EditGoal />} />
          <Route path="/investments" element={<Investments />} />
          <Route path="/holdings/:id/edit" element={<EditHolding />} />
          <Route path="/receipt-scan" element={<ReceiptScan />} />
          <Route path="/reprioritize" element={<Reprioritize />} />
          <Route path="/assistant" element={<AssistantChat />} />
          <Route path="/more" element={<More />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/analysis" element={<Analysis />} />
          <Route path="/household" element={<Household />} />
        </Routes>
      </AppLayout>
    </div>
  )
}
