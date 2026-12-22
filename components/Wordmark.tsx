export default function Wordmark({
  className = "",
  deezClassName = "text-brand",
  chatsClassName = "text-white",
}: {
  className?: string;
  deezClassName?: string;
  chatsClassName?: string;
}) {
  return (
    <span className={className}>
      <span className={deezClassName}>Deez</span>
      <span className={chatsClassName}>Chats</span>
    </span>
  );
}
