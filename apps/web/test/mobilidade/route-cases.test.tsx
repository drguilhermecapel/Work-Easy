import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouteCases } from '../../components/mobility/RouteCases';
import { invokeFunction } from '../../services/client';
import { setRouteWaypoints } from '../../services/rideLocalMap';
import { listRideRouteCases, prepareRoute, measureRoute, type RideRouteCase } from '../../services/rideRoutes';
// Rendering WebGL is covered by the map acceptance check; exercise the surrounding form here.
vi.mock('../../components/mobility/LocalRideMap', () => ({
  LocalRideMap: ({label}: {label?:string}) => <div aria-label={label} />,
}));
vi.mock('../../services/rideRoutes', async (original) => ({
  ...await original<typeof import('../../services/rideRoutes')>(),
  listRideRouteCases:vi.fn(),prepareRoute:vi.fn(),measureRoute:vi.fn(),completeRoute:vi.fn(),
}));
vi.mock('../../services/client', async (original) => ({
  ...await original<typeof import('../../services/client')>(),
  invokeFunction: vi.fn(),
}));
vi.mock('../../services/rideLocalMap', async (original) => ({
  ...await original<typeof import('../../services/rideLocalMap')>(),
  setRouteWaypoints: vi.fn(),
}));
const caseRow:RideRouteCase={
  id:'route-id',booking_id:null,status:'awaiting_review',origin_area:'Saúde',destination_area:'Jabaquara',
  service_endpoint:null,origin:null,destination:null,can_complete:false,can_claim:false,can_verify:false,can_quote:false,minutes:null,meters:null,valid_until:null,
};
beforeEach(()=>{vi.resetAllMocks();vi.mocked(listRideRouteCases).mockResolvedValue([]);});
describe('pontos da rota e medição assistida',()=>{
  it.each(['Saúde', 'Jabaquara'])('o cliente fornece apenas o destino da ida, inclusive dentro de uma região (%s)',async(regiaoDestino)=>{
    const user=userEvent.setup();
    render(<RouteCases bookingId="booking-id" areas={['Saúde','Jabaquara']} isServiceClient />);
    expect(screen.getAllByLabelText('Endereço ou ponto de encontro')).toHaveLength(1);
    expect(screen.queryByRole('group',{name:'Embarque'})).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Região de embarque'),'Saúde');
    await user.selectOptions(screen.getByLabelText('Região de destino'),regiaoDestino);
    const destination=within(screen.getByRole('group',{name:'Destino'}));
    await user.type(destination.getByLabelText('Endereço ou ponto de encontro'),'Ponto de atendimento fictício');
    // No place was chosen from the search, so the region is asked and the coordinates go through the manual path
    expect(destination.queryByLabelText('Latitude')).toBeNull();
    await user.click(destination.getByRole('button',{name:'Informar coordenadas'}));
    await user.type(destination.getByLabelText('Latitude'),'-23.6');
    await user.type(destination.getByLabelText('Longitude'),'-46.6');
    await user.click(screen.getByRole('button',{name:'Enviar pontos para medição'}));
    expect(prepareRoute).toHaveBeenCalledWith(expect.any(String),'booking-id','Saúde',regiaoDestino,null,
      {label:'Ponto de atendimento fictício',lat:-23.6,lng:-46.6},'destination');
  });
  it('apenas o revisor atribuído vê o formulário de distância',async()=>{
    const user=userEvent.setup();vi.mocked(listRideRouteCases).mockResolvedValue([{...caseRow,can_verify:true}]);
    render(<RouteCases admin bookingId={null} areas={[]} />);
    await user.type(await screen.findByLabelText('Distância por vias (metros)'),'6000');
    await user.type(screen.getByLabelText('Duração prevista (minutos)'),'20');
    await user.type(screen.getByLabelText('Referência da medição autorizada'),'referencia-de-ensaio');
    await user.click(screen.getByRole('button',{name:'Validar trajeto'}));
    await waitFor(()=>expect(measureRoute).toHaveBeenCalledWith('route-id',6000,20,'referencia-de-ensaio'));
  });
});

describe('trajeto da central no pedido da rede própria', () => {
  const areas = ['Saúde', 'Jabaquara'];
  const initialPoints = {
    origin: { label: 'Portaria', lat: -23.619, lng: -46.636 },
    destination: { label: 'Terminal', lat: -23.646, lng: -46.641 },
  };

  it('consulta só as coordenadas sem área e preserva a referência no envio', async () => {
    const user = userEvent.setup();
    vi.mocked(invokeFunction).mockResolvedValueOnce({ areas: ['Saúde'] }).mockResolvedValueOnce({ verified: true });
    vi.mocked(prepareRoute).mockResolvedValue({ id: 'nova-rota' });
    render(<RouteCases bookingId={null} areas={areas} initialInstruction="Portão 2"
      initialPoints={{ ...initialPoints, destination: { ...initialPoints.destination, area: 'Jabaquara' } }} />);
    expect(screen.getByText(/sem enviá-las à Geoapify/)).toBeVisible();
    expect(screen.getByText('Portaria')).toBeVisible();
    expect(screen.getByText('Terminal')).toBeVisible();
    expect(screen.getByText('Jabaquara', { selector: 'strong' })).toBeVisible();
    expect(await screen.findByText('Saúde', { selector: 'strong' })).toBeVisible();
    expect(invokeFunction).toHaveBeenCalledExactlyOnceWith('ride-geocode', {
      area_points: [{ lat: -23.619, lng: -46.636 }],
    });
    await user.click(screen.getByRole('button', { name: 'Enviar pontos para medição' }));
    expect(prepareRoute).toHaveBeenCalledWith(expect.any(String), null, 'Saúde', 'Jabaquara',
      initialPoints.origin, initialPoints.destination, null);
    expect(setRouteWaypoints).toHaveBeenCalledWith('nova-rota', [], 'Portão 2');
  });

  it('mantém a seleção manual quando a consulta das duas regiões falha', async () => {
    const user = userEvent.setup();
    vi.mocked(invokeFunction).mockRejectedValue(new Error('offline'));
    render(<RouteCases bookingId={null} areas={areas} initialPoints={initialPoints} />);
    await waitFor(() => expect(invokeFunction).toHaveBeenCalledExactlyOnceWith('ride-geocode', {
      area_points: [{ lat: -23.619, lng: -46.636 }, { lat: -23.646, lng: -46.641 }],
    }));
    const region = screen.getByLabelText('Região de embarque');
    await user.selectOptions(region, 'Saúde');
    expect(region).toHaveValue('Saúde');
    await user.click(screen.getByRole('button', { name: 'Trocar o ponto Embarque' }));
    expect(region).toHaveValue('');
  });

  it('descarta a área atrasada se a pessoa mudou o ponto ou a região', async () => {
    const user = userEvent.setup();
    let finish!: (answer: { areas: string[] }) => void;
    vi.mocked(invokeFunction).mockReturnValue(new Promise(resolve => { finish = resolve; }));
    render(<RouteCases bookingId={null} areas={areas} initialPoints={initialPoints} />);
    await waitFor(() => expect(invokeFunction).toHaveBeenCalled());
    await user.click(screen.getByRole('button', { name: 'Trocar o ponto Embarque' }));
    await user.selectOptions(screen.getByLabelText('Região de destino'), 'Saúde');
    await act(async () => finish({ areas: ['Saúde', 'Jabaquara'] }));
    expect(screen.getByLabelText('Região de embarque')).toHaveValue('');
    expect(screen.getByLabelText('Região de destino')).toHaveValue('Saúde');
  });

  it('não repete uma consulta sem cobertura quando o painel atualiza', async () => {
    vi.mocked(invokeFunction).mockResolvedValue({ areas: ['Saúde', null] });
    const view = render(<RouteCases bookingId={null} areas={areas} initialPoints={initialPoints} />);
    await screen.findByText('Saúde', { selector: 'strong' });
    expect(screen.getByLabelText('Região de destino')).toHaveValue('');
    vi.useFakeTimers();
    try {
      view.rerender(<RouteCases bookingId={null} areas={[...areas]} initialPoints={initialPoints} />);
      await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
      expect(invokeFunction).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('ignora os dados de corrida avulsa em um atendimento', async () => {
    render(<RouteCases bookingId="serviço" areas={areas} initialPoints={initialPoints} initialInstruction="Portão 2" />);
    await waitFor(() => expect(listRideRouteCases).toHaveBeenCalled());
    expect(screen.queryByText('Portaria')).toBeNull();
    expect(screen.queryByText('Terminal')).toBeNull();
    expect(screen.getByLabelText('Instrução de embarque (opcional)')).toHaveValue('');
    expect(screen.queryByText(/sem enviá-las à Geoapify/)).toBeNull();
    expect(invokeFunction).not.toHaveBeenCalled();
  });
});
