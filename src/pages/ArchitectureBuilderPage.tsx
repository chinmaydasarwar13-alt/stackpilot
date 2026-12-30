import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  addEdge,
  useEdgesState,
  useNodesState,
  Connection,
  Edge,
  Node,
  Handle,
  Position,
  BackgroundVariant,
  NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { toPng, toSvg } from 'html-to-image';
import {
  Play,
  Save,
  Download,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  RotateCcw,
  FolderOpen,
} from 'lucide-react';
import { useCloudStore } from '../engine/cloudStore';
import {
  ArchEdge,
  ArchNode,
  ArchitectureValidationReport,
  validateArchitecture,
} from '../engine/validation';
import { ServiceIcon } from '../components/layout/ServiceIcon';

const PALETTE: { kind: string; label: string; iconId: string; category: string }[] = [
  { kind: 'route53', label: 'Route 53', iconId: 'route53', category: 'Edge' },
  { kind: 'cloudfront', label: 'CloudFront', iconId: 'cloudfront', category: 'Edge' },
  { kind: 'alb', label: 'Load Balancer', iconId: 'elb', category: 'Network' },
  { kind: 'igw', label: 'Internet Gateway', iconId: 'igw', category: 'Network' },
  { kind: 'nat', label: 'NAT Gateway', iconId: 'nat-gateway', category: 'Network' },
  { kind: 'public-subnet', label: 'Public Subnet', iconId: 'subnets', category: 'Network' },
  { kind: 'private-subnet', label: 'Private Subnet', iconId: 'vpc', category: 'Network' },
  { kind: 'sg', label: 'Security Group', iconId: 'sg', category: 'Security' },
  { kind: 'iam', label: 'IAM Role', iconId: 'iam', category: 'Security' },
  { kind: 'ec2', label: 'EC2 Instance', iconId: 'ec2', category: 'Compute' },
  { kind: 'autoscaling', label: 'Auto Scaling', iconId: 'autoscaling', category: 'Compute' },
  { kind: 'lambda', label: 'Lambda', iconId: 'lambda', category: 'Compute' },
  { kind: 'api-gateway', label: 'API Gateway', iconId: 'eventbridge', category: 'Integration' },
  { kind: 's3', label: 'S3 Bucket', iconId: 's3', category: 'Storage' },
  { kind: 'rds', label: 'RDS Database', iconId: 'rds', category: 'Data' },
  { kind: 'dynamodb', label: 'DynamoDB', iconId: 'dynamodb', category: 'Data' },
  { kind: 'sqs', label: 'SQS Queue', iconId: 'sqs', category: 'Integration' },
  { kind: 'sns', label: 'SNS Topic', iconId: 'sns', category: 'Integration' },
];

type AwsNodeData = {
  kind: string;
  label: string;
  iconId: string;
  color?: string;
  subtitle?: string;
  publicAccess?: boolean;
};

const AwsFlowNode: React.FC<NodeProps<Node<AwsNodeData>>> = ({ data, selected }) => {
  return (
    <div
      className={`min-w-[152px] rounded-[2px] border bg-panel px-3 py-2 transition-colors ${
        selected ? 'border-accent ring-1 ring-accent/50' : 'border-line-strong'
      }`}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!h-2 !w-2 !bg-zinc-400 !border-panel"
      />
      <div className="flex items-center gap-2.5">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[5px] border border-line bg-inset">
          <ServiceIcon id={data.iconId || data.kind} className="h-3.5 w-3.5 text-ink-secondary" />
        </div>
        <div className="min-w-0">
          <div className="truncate text-[12px] font-medium text-ink">{data.label}</div>
          <div className="truncate font-mono text-[10px] text-ink-muted">
            {data.subtitle || (data.publicAccess ? 'public' : data.kind)}
          </div>
        </div>
      </div>
      {data.kind === 's3' && data.publicAccess && (
        <div className="mt-2 border-t border-line pt-1.5 flex items-center gap-1 text-[10px] font-medium text-red-500 dark:text-red-400">
          <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
          Public access enabled
        </div>
      )}
      <Handle
        type="source"
        position={Position.Right}
        className="!h-2 !w-2 !bg-accent !border-panel"
      />
    </div>
  );
};

const EDGE_STYLE = { stroke: 'rgb(113 113 122 / 0.7)' };

const STARTER_NODES: Node<AwsNodeData>[] = [
  { id: 'n-r53', type: 'awsNode', position: { x: 40, y: 180 }, data: { kind: 'route53', label: 'Route 53', iconId: 'route53', subtitle: 'app.example.com' } },
  { id: 'n-igw', type: 'awsNode', position: { x: 250, y: 60 }, data: { kind: 'igw', label: 'Internet Gateway', iconId: 'igw', subtitle: 'default-igw' } },
  { id: 'n-alb', type: 'awsNode', position: { x: 250, y: 180 }, data: { kind: 'alb', label: 'Load Balancer', iconId: 'elb', subtitle: 'public-alb' } },
  { id: 'n-pub', type: 'awsNode', position: { x: 250, y: 300 }, data: { kind: 'public-subnet', label: 'Public Subnet', iconId: 'subnets', subtitle: '10.0.1.0/24' } },
  { id: 'n-sg', type: 'awsNode', position: { x: 480, y: 60 }, data: { kind: 'sg', label: 'Security Group', iconId: 'sg', subtitle: 'web-server-sg' } },
  { id: 'n-ec2', type: 'awsNode', position: { x: 480, y: 180 }, data: { kind: 'ec2', label: 'EC2 Instance', iconId: 'ec2', subtitle: 'web-app-01' } },
  { id: 'n-nat', type: 'awsNode', position: { x: 480, y: 300 }, data: { kind: 'nat', label: 'NAT Gateway', iconId: 'nat-gateway', subtitle: 'outbound-only' } },
  { id: 'n-prv', type: 'awsNode', position: { x: 710, y: 300 }, data: { kind: 'private-subnet', label: 'Private Subnet', iconId: 'vpc', subtitle: '10.0.2.0/24' } },
  { id: 'n-rds', type: 'awsNode', position: { x: 710, y: 180 }, data: { kind: 'rds', label: 'RDS Database', iconId: 'rds', subtitle: 'postgres-16' } },
  { id: 'n-s3', type: 'awsNode', position: { x: 710, y: 60 }, data: { kind: 's3', label: 'S3 Bucket', iconId: 's3', subtitle: 'cloudlab-assets', publicAccess: false } },
];

const STARTER_EDGES: Edge[] = [
  { id: 'e1', source: 'n-r53', target: 'n-alb', animated: true, style: EDGE_STYLE },
  { id: 'e2', source: 'n-igw', target: 'n-alb', style: EDGE_STYLE },
  { id: 'e3', source: 'n-alb', target: 'n-ec2', animated: true, style: EDGE_STYLE },
  { id: 'e4', source: 'n-sg', target: 'n-ec2', style: EDGE_STYLE },
  { id: 'e5', source: 'n-ec2', target: 'n-rds', animated: true, style: EDGE_STYLE },
  { id: 'e6', source: 'n-ec2', target: 'n-s3', style: EDGE_STYLE },
  { id: 'e7', source: 'n-pub', target: 'n-nat', style: EDGE_STYLE },
  { id: 'e8', source: 'n-nat', target: 'n-prv', style: EDGE_STYLE },
];

export const ArchitectureBuilderPage: React.FC = () => {
  const store = useCloudStore();
  const canvasRef = useRef<HTMLDivElement>(null);

  const [nodes, setNodes, onNodesChange] = useNodesState<Node<AwsNodeData>>(STARTER_NODES);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(STARTER_EDGES);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [archName, setArchName] = useState('Production Web 3-Tier');
  const [report, setReport] = useState<ArchitectureValidationReport | null>(null);

  const nodeTypes = useMemo(() => ({ awsNode: AwsFlowNode }), []);

  const onConnect = useCallback(
    (conn: Connection) =>
      setEdges((eds) => addEdge({ ...conn, animated: true, style: EDGE_STYLE }, eds)),
    [setEdges]
  );

  const addNodeFromPalette = (item: (typeof PALETTE)[number]) => {
    const id = `n-${Date.now().toString(36)}`;
    const newNode: Node<AwsNodeData> = {
      id,
      type: 'awsNode',
      position: { x: 180 + Math.random() * 220, y: 120 + Math.random() * 160 },
      data: {
        kind: item.kind,
        label: item.label,
        iconId: item.iconId,
        subtitle: item.kind === 'ec2' ? 't3.micro' : item.kind === 's3' ? 'private' : item.category.toLowerCase(),
        publicAccess: false,
      },
    };
    setNodes((ns) => [...ns, newNode]);
    setSelectedNodeId(id);
  };

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) ?? null;

  const handleValidate = () => {
    const rep = validateArchitecture(nodes as unknown as ArchNode[], edges as unknown as ArchEdge[], store);
    setReport(rep);
    store.pushToast(
      rep.score >= 80 ? 'success' : rep.score >= 50 ? 'warning' : 'error',
      `Score ${rep.score}/100`,
      `${rep.findings.filter((f) => f.severity === 'error').length} error(s), ${rep.securityWarnings} warning(s).`
    );
  };

  const handleSave = () => {
    store.saveArchitecture({
      name: archName.trim() || 'Untitled Architecture',
      description: `${nodes.length} nodes, ${edges.length} connections`,
      nodes: nodes.map((n) => ({ id: n.id, type: n.type ?? 'awsNode', position: n.position, data: n.data })),
      edges: edges.map((e) => ({ id: e.id, source: e.source, target: e.target })),
    });
    store.pushToast('success', 'Saved', `"${archName}" saved to workspace.`);
  };

  const exportDiagram = async (format: 'png' | 'svg') => {
    if (!canvasRef.current) return;
    try {
      const bg = document.documentElement.classList.contains('dark') ? '#0f141a' : '#f2f3f3';
      const dataUrl =
        format === 'png'
          ? await toPng(canvasRef.current, { backgroundColor: bg })
          : await toSvg(canvasRef.current, { backgroundColor: bg });
      const link = document.createElement('a');
      link.download = `${archName.toLowerCase().replace(/\s+/g, '-')}.${format}`;
      link.href = dataUrl;
      link.click();
      store.pushToast('success', `Exported ${format.toUpperCase()}`, 'Diagram downloaded.');
    } catch {
      store.pushToast('error', 'Export Failed', 'Could not render diagram image.');
    }
  };

  return (
    <div className="flex h-[calc(100vh-2.75rem)] flex-col">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-panel px-4 py-2">
        <div className="flex items-center gap-2">
          <input
            value={archName}
            onChange={(e) => setArchName(e.target.value)}
            className="input-aws w-52 font-medium"
            aria-label="Architecture name"
          />
          <button onClick={handleSave} className="btn-secondary">
            <Save className="h-3.5 w-3.5" /> Save
          </button>
          <button onClick={handleValidate} className="btn-primary">
            <Play className="h-3.5 w-3.5" /> Validate
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => {
              setNodes(STARTER_NODES);
              setEdges(STARTER_EDGES);
              setReport(null);
            }}
            className="btn-ghost text-[12px]"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset template
          </button>
          <button onClick={() => exportDiagram('png')} className="btn-secondary">
            <Download className="h-3.5 w-3.5" /> PNG
          </button>
          <button onClick={() => exportDiagram('svg')} className="btn-secondary">
            <Download className="h-3.5 w-3.5" /> SVG
          </button>
          <button
            onClick={() => {
              setNodes([]);
              setEdges([]);
              setReport(null);
            }}
            className="btn-danger"
          >
            <Trash2 className="h-3.5 w-3.5" /> Clear
          </button>
        </div>
      </div>

      <div className="flex flex-1 min-h-0 flex-col lg:flex-row">
        {/* Node Palette */}
        <aside className="w-full shrink-0 border-b border-line bg-chrome/60 p-3 lg:w-52 lg:overflow-y-auto lg:border-b-0 lg:border-r">
          <div className="mb-2 px-1 text-[10.5px] font-medium uppercase tracking-[0.04em] text-ink-muted">
            Components
          </div>
          <div className="grid grid-cols-2 gap-1 lg:grid-cols-1">
            {PALETTE.map((item) => (
              <button
                key={item.kind}
                onClick={() => addNodeFromPalette(item)}
                className="flex items-center gap-2 rounded-[5px] px-2 py-1.5 text-left text-[12px] text-ink-secondary transition-colors hover:bg-elevated hover:text-ink"
              >
                <ServiceIcon id={item.iconId} className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                <span className="truncate">{item.label}</span>
              </button>
            ))}
          </div>

          {store.architectures.length > 0 && (
            <div className="mt-5 border-t border-line pt-3">
              <div className="mb-2 flex items-center gap-1.5 px-1 text-[10.5px] font-medium uppercase tracking-[0.04em] text-ink-muted">
                <FolderOpen className="h-3 w-3" /> Saved ({store.architectures.length})
              </div>
              <div className="space-y-1">
                {store.architectures.map((a) => (
                  <button
                    key={a.id}
                    onClick={() => {
                      setArchName(a.name);
                      setNodes(a.nodes as unknown as Node<AwsNodeData>[]);
                      setEdges(a.edges as unknown as Edge[]);
                      setReport(null);
                    }}
                    className="w-full truncate rounded-[5px] px-2 py-1.5 text-left text-[12px] text-ink-secondary hover:bg-elevated hover:text-ink transition-colors"
                  >
                    {a.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </aside>

        {/* Canvas */}
        <div ref={canvasRef} className="flex-1 min-h-[380px] bg-canvas">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            nodeTypes={nodeTypes}
            onNodeClick={(_, n) => setSelectedNodeId(n.id)}
            onPaneClick={() => setSelectedNodeId(null)}
            fitView
          >
            <Background variant={BackgroundVariant.Dots} gap={22} size={1} color="rgb(113 113 122 / 0.25)" />
            <Controls />
            <MiniMap nodeColor="#e59938" maskColor="rgb(0 0 0 / 0.12)" />
          </ReactFlow>
        </div>

        {/* Right Inspector & Validation */}
        <aside className="w-full shrink-0 border-t border-line bg-panel p-4 lg:w-72 lg:overflow-y-auto lg:border-l lg:border-t-0 space-y-5">
          {selectedNode && (
            <div className="space-y-3 border-b border-line pb-4">
              <div className="flex items-center justify-between">
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.04em] text-ink-muted">
                  Inspector
                </h3>
                <button
                  onClick={() => {
                    setNodes((ns) => ns.filter((n) => n.id !== selectedNode.id));
                    setEdges((es) => es.filter((e) => e.source !== selectedNode.id && e.target !== selectedNode.id));
                    setSelectedNodeId(null);
                  }}
                  className="text-[11.5px] text-red-500 hover:underline"
                >
                  Remove
                </button>
              </div>
              <div>
                <label className="label-aws">Label</label>
                <input
                  value={selectedNode.data.label}
                  onChange={(e) =>
                    setNodes((ns) =>
                      ns.map((n) => (n.id === selectedNode.id ? { ...n, data: { ...n.data, label: e.target.value } } : n))
                    )
                  }
                  className="input-aws"
                />
              </div>
              <div>
                <label className="label-aws">Spec / Subtitle</label>
                <input
                  value={selectedNode.data.subtitle ?? ''}
                  onChange={(e) =>
                    setNodes((ns) =>
                      ns.map((n) => (n.id === selectedNode.id ? { ...n, data: { ...n.data, subtitle: e.target.value } } : n))
                    )
                  }
                  className="input-aws font-mono"
                />
              </div>
              {selectedNode.data.kind === 's3' && (
                <label className="flex items-center gap-2 text-[12px] text-ink-secondary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(selectedNode.data.publicAccess)}
                    onChange={(e) =>
                      setNodes((ns) =>
                        ns.map((n) =>
                          n.id === selectedNode.id
                            ? { ...n, data: { ...n.data, publicAccess: e.target.checked } }
                            : n
                        )
                      )
                    }
                  />
                  Public access enabled
                </label>
              )}
            </div>
          )}

          <div>
            <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-ink-muted">
              Validation Report
            </h3>
            {!report ? (
              <p className="text-[12px] leading-relaxed text-ink-muted">
                Click <span className="font-medium text-ink">Validate</span> to inspect routing paths, missing dependencies, and live simulated account security posture.
              </p>
            ) : (
              <div className="space-y-3">
                <div className="flex items-baseline justify-between border-b border-line pb-3">
                  <span className={`text-[24px] font-semibold tabular-nums tracking-[-0.03em] ${
                    report.score >= 80 ? 'text-emerald-600 dark:text-emerald-400' : report.score >= 50 ? 'text-amber-600 dark:text-amber-400' : 'text-red-500'
                  }`}>
                    {report.score}<span className="text-[13px] font-normal text-ink-muted">/100</span>
                  </span>
                  <span className="text-[11px] tabular-nums text-ink-muted">
                    {report.passedConnections} ok · {report.failedConnections} err · {report.securityWarnings} warn
                  </span>
                </div>
                <p className="text-[11.5px] leading-relaxed text-ink-secondary">{report.summary}</p>
                <div className="space-y-2">
                  {report.findings.map((f, i) => (
                    <div
                      key={i}
                      className="flex items-start gap-2 rounded-[5px] border border-line bg-inset p-2.5 text-[11.5px]"
                    >
                      {f.severity === 'error' ? (
                        <XCircle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-red-500" />
                      ) : f.severity === 'warning' ? (
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-500" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5 text-emerald-500" />
                      )}
                      <div>
                        <div className="font-medium text-ink">{f.title}</div>
                        <div className="mt-0.5 text-ink-muted leading-snug">{f.detail}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
