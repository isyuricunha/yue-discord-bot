export function WizardSteps({ step, steps }: { step: number; steps: readonly string[] }) {
  return <nav aria-label="Etapas da configuração" className="lunar-wizard-steps">
    <ol>{steps.map((label,index)=><li key={label} aria-current={index+1===step?'step':undefined} data-completed={index+1<step}>
      <span aria-hidden="true">{index+1<step?'✓':String(index+1).padStart(2,'0')}</span>
      <span>{label}</span>
    </li>)}</ol>
  </nav>
}
