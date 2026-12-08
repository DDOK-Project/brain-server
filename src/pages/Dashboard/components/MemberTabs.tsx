type MemberTabsProps = {
  teamMembers: { id: number; name: string }[]
  selectedMemberId: number | null
  onSelectMember: (id: number | null) => void
}

export default function MemberTabs({
  teamMembers,
  selectedMemberId,
  onSelectMember,
}: MemberTabsProps) {
  const tabs = [{ id: null, name: 'All' }, ...teamMembers]

  return (
    <div className="workspace-member-strip" role="group" aria-label="Filter by member">
      {tabs.map(({ id, name }) => (
        <button
          key={id ?? 'all'}
          className="workspace-member-strip__button"
          type="button"
          aria-pressed={id === selectedMemberId}
          onClick={() => onSelectMember(id)}
        >
          {name}
        </button>
      ))}
    </div>
  )
}