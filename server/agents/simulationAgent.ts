import type {
  IncomingTikTokEvent,
  SimulationIntensity,
  SimulationStatus,
  ViewerCommand,
} from '../../src/shared/types';

const BOT_USERS = [
  'Noxus_TV',
  'Mina_Raid',
  'Kaelen_FR',
  'SoraBlitz',
  'Yanis_Live',
  'LinaShadow',
  'DracoV2',
  'Ayoub_GG',
  'Chloé_Arc',
  'Tarik_Pro',
  'Ines_Fire',
  'Rayan_93',
  'Zoe_Shield',
  'Hugo_Crit',
  'Nadia_Heal',
  'Omar_Boss',
];

const COMMAND_POOL: ViewerCommand[] = [
  'ATTAQUE',
  'ATTAQUE',
  'ATTAQUE',
  'FEU',
  'FEU',
  'BOUCLIER',
  'HEAL',
  'GO',
];

export class SimulationAgent {
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private intensity: SimulationIntensity = 'normal';
  private eventsGenerated = 0;

  constructor(private emitEvent: (event: IncomingTikTokEvent) => void) {}

  private intervalFor(intensity: SimulationIntensity): number {
    if (intensity === 'calm') return 1450;
    if (intensity === 'hype') return 360;
    return 760;
  }

  public start(intensity?: SimulationIntensity): void {
    if (intensity) this.intensity = intensity;
    this.stop();
    this.running = true;
    const delay = this.intervalFor(this.intensity);
    this.timer = setInterval(() => this.emitRandomEvent(), delay);
  }

  public setIntensity(intensity: SimulationIntensity): void {
    this.intensity = intensity;
    if (this.running) {
      this.start(intensity);
    }
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.running = false;
  }

  private randomUser(): string {
    return BOT_USERS[Math.floor(Math.random() * BOT_USERS.length)];
  }

  public emitRandomEvent(): void {
    const roll = Math.random();
    const user = this.randomUser();
    this.eventsGenerated += 1;

    if (roll < 0.62) {
      const cmd = COMMAND_POOL[Math.floor(Math.random() * COMMAND_POOL.length)];
      this.emitEvent({
        kind: 'comment',
        username: user,
        displayName: user,
        text: cmd,
        source: 'simulation',
      });
    } else if (roll < 0.8) {
      this.emitEvent({
        kind: 'like',
        username: user,
        displayName: user,
        likeCount: 5 + Math.floor(Math.random() * 20),
        source: 'simulation',
      });
    } else if (roll < 0.91) {
      const tierRoll = Math.random();
      this.emitEvent({
        kind: 'gift',
        username: user,
        displayName: user,
        giftKeyword: tierRoll > 0.84 ? 'lion' : tierRoll > 0.45 ? 'heart' : 'rose',
        coinValue: tierRoll > 0.84 ? 500 : tierRoll > 0.45 ? 100 : 1,
        repeatCount: 1,
        source: 'simulation',
      });
    } else if (roll < 0.96) {
      this.emitEvent({
        kind: 'follow',
        username: `${user}_${Math.floor(10 + Math.random() * 89)}`,
        displayName: user,
        source: 'simulation',
      });
    } else {
      this.emitEvent({
        kind: 'share',
        username: user,
        displayName: user,
        source: 'simulation',
      });
    }
  }

  public triggerManual(event: IncomingTikTokEvent): void {
    this.eventsGenerated += 1;
    this.emitEvent({ ...event, source: event.source ?? 'simulation' });
  }

  public getStatus(): SimulationStatus {
    return {
      running: this.running,
      intensity: this.intensity,
      eventsGenerated: this.eventsGenerated,
    };
  }
}
