import { useState } from 'react';
import {
  ArrowLeft,
  FileCheck2,
  Lock,
  Scale,
  ShieldCheck,
} from 'lucide-react';
import { NBudgetLogo } from './NBudgetLogo';
import { Tilt3DCard } from './Tilt3DCard';

type LegalTab = 'mentions' | 'confidentialite' | 'conditions';

interface LegalViewProps {
  onBack: () => void;
}

export function LegalView({ onBack }: LegalViewProps) {
  const [tab, setTab] = useState<LegalTab>('mentions');

  const tabs: { id: LegalTab; label: string; icon: typeof Scale }[] = [
    { id: 'mentions', label: 'Mentions', icon: Scale },
    { id: 'confidentialite', label: 'Confidentialité', icon: ShieldCheck },
    { id: 'conditions', label: 'Conditions', icon: FileCheck2 },
  ];

  return (
    <div className="mx-auto max-w-3xl space-y-4 sm:space-y-5">
      {/* Header */}
      <div className="flex items-center gap-2.5 px-0.5">
        <button
          type="button"
          onClick={onBack}
          aria-label="Retour"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-white text-[#111113] shadow-[0_2px_10px_-4px_rgba(17,17,19,0.08)] transition-colors hover:bg-[#FAFAFC] dark:bg-[#16161A] dark:text-[#F4F4F5] dark:shadow-none dark:hover:bg-[#1F1F26]"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <div className="min-w-0">
          <h1 className="nb-text-reveal truncate whitespace-nowrap text-[18px] font-bold tracking-[-0.03em] text-[#111113] dark:text-[#F4F4F5] sm:text-[21px]">
            Mentions légales
          </h1>
          <p className="nb-text-reveal-delay hidden text-[12px] text-[#6E6E77] dark:text-[#A1A1AA] sm:block">
            Informations légales, protection des données locales et conditions d’utilisation.
          </p>
        </div>
      </div>

      {/* Brand Summary Strip */}
      <Tilt3DCard maxTilt={3.5} className="nb-card-enter nb-stagger-1 rounded-lg">
        <section className="flex flex-col justify-between gap-4 rounded-lg bg-[linear-gradient(145deg,#1C1C21_0%,#101013_100%)] p-5 text-white shadow-[0_18px_40px_-20px_rgba(17,17,19,0.45)] dark:bg-[linear-gradient(145deg,#1F1F27_0%,#15151A_100%)] dark:shadow-none sm:flex-row sm:items-center sm:p-6">
          <div className="flex items-center gap-3.5">
            <NBudgetLogo size={44} className="bg-white/[0.1]" />
            <div>
              <div className="text-[15.5px] font-bold tracking-[-0.03em]">
                N <span className="font-medium text-white/60">Budget</span>
              </div>
              <div className="text-[11px] text-white/60">
                Noir Budget · Édition locale hors ligne
              </div>
            </div>
          </div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#34D399]">
            <Lock className="h-3.5 w-3.5 shrink-0" />
            <span>Données stockées sur votre appareil</span>
          </div>
        </section>
      </Tilt3DCard>

      {/* Segmented Navigation */}
      <div
        role="tablist"
        aria-label="Sections légales"
        className="nb-card-enter nb-stagger-2 grid grid-cols-3 gap-1 rounded-md bg-white/80 p-1 shadow-[0_1px_8px_-4px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none sm:inline-flex"
      >
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={`nb-nav-item flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded px-3 text-[11px] font-medium transition-all sm:px-4 sm:text-[12px] ${
                active
                  ? 'bg-[#111113] text-white dark:bg-[#F4F4F5] dark:text-[#0C0C0E]'
                  : 'text-[#6E6E77] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Content */}
      <article
        key={tab}
        className="nb-subtab-enter space-y-4 rounded-lg bg-white p-5 text-[12.5px] leading-relaxed text-[#27272A] shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:text-[#D4D4D8] dark:shadow-none sm:p-7"
      >
        {tab === 'mentions' && (
          <>
            <section className="space-y-1.5">
              <h2 className="text-[13.5px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
                Éditeur de l’application
              </h2>
              <p>
                <strong>N Budget (Noir Budget)</strong> est une application progressive de suivi
                budgétaire quotidien et de gestion des rappels, conçue pour fonctionner
                localement et hors ligne sur mobile (Android et iOS) et ordinateur.
              </p>
              <p className="text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">
                Contact éditeur : ilionsdigitale@gmail.com
              </p>
            </section>

            <section className="space-y-1.5 rounded-md bg-[#F5F5F8] p-4 dark:bg-[#1E1E24]">
              <h2 className="text-[13.5px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
                Fonctionnement local sans serveur distant
              </h2>
              <p className="text-[12px]">
                Dans sa version actuelle, N Budget ne requiert aucune création de compte en
                ligne et n’envoie vos opérations financières vers aucun serveur externe.
                L’application conserve vos dépenses, rappels et préférences directement dans la
                mémoire locale de votre navigateur.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-[13.5px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
                Propriété intellectuelle
              </h2>
              <p>
                Le nom <strong>N Budget</strong>, le monogramme géométrique, la charte visuelle,
                les icônes d’application et les éléments logiciels associés sont protégés par les
                règles relatives à la propriété intellectuelle. Toute reproduction ou
                exploitation non autorisée est interdite.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-[13.5px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
                Responsabilité
              </h2>
              <p>
                Les tableaux de bord, totaux, rapports et factures récapitulatives générés par
                N Budget sont fournis à titre indicatif pour faciliter votre organisation
                personnelle ou courante. Ils ne constituent pas un conseil fiscal, juridique ou
                comptable certifié.
              </p>
            </section>
          </>
        )}

        {tab === 'confidentialite' && (
          <>
            <section className="space-y-1.5">
              <h2 className="text-[13.5px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
                Vos données restent chez vous
              </h2>
              <p>
                Toutes les informations saisies (montants, libellés, notes, rappels, devise,
                coordonnées facultatives de rapport) sont enregistrées uniquement sur votre
                appareil. Nous ne vendons, ne partageons et n’analysons aucune donnée
                personnelle.
              </p>
            </section>

            <section className="space-y-1.5 rounded-md bg-[#E7F4ED] p-4 text-[#0D2E1E] dark:bg-[#13221C] dark:text-[#ECFDF5]">
              <h2 className="text-[13.5px] font-semibold tracking-tight">
                Aucun traceur ni publicité
              </h2>
              <p className="text-[12px] opacity-90">
                N Budget n’utilise ni cookies publicitaires, ni suivi marketing, ni mesure
                d’audience tierce. Seules les polices d’écriture peuvent être chargées depuis
                Google Fonts lors de la première ouverture, puis mises en cache localement.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-[13.5px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
                Sécurité par code PIN local
              </h2>
              <p>
                Lorsque vous activez le verrouillage par code PIN dans les Préférences, le code
                n’est jamais conservé en clair : seule une empreinte chiffrée (SHA-256 salée)
                est enregistrée sur l’appareil, avec une pause temporaire après 5 essais
                erronés.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-[13.5px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
                Vos droits : export et suppression
              </h2>
              <p>
                Vous pouvez à tout moment exporter vos données (JSON, CSV, HTML ou PDF) ou
                supprimer définitivement l’ensemble de vos dépenses depuis les Préférences.
                Pensez à effectuer une sauvegarde régulière avant de réinitialiser votre
                navigateur ou de changer de téléphone.
              </p>
            </section>
          </>
        )}

        {tab === 'conditions' && (
          <>
            <section className="space-y-1.5">
              <h2 className="text-[13.5px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
                Objet du service
              </h2>
              <p>
                N Budget permet d’enregistrer des dépenses quotidiennes, de programmer des
                rappels locaux et d’éditer des rapports récapitulatifs (mensuels, trimestriels,
                annuels ou sur période libre) depuis un navigateur compatible.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-[13.5px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
                Sauvegardes et intégrité
              </h2>
              <p>
                Les données étant hébergées localement dans votre navigateur (stockage local),
                l’effacement des données du site ou la désinstallation du navigateur peut
                entraîner leur perte définitive. L’utilisateur demeure responsable de ses
                sauvegardes externes.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-[13.5px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
                Rappels et notifications locales
              </h2>
              <p>
                Les alarmes et notifications dépendent des autorisations et des règles de mise
                en veille propres à chaque système (Android, iOS, ordinateur). Elles sont
                principalement déclenchées lorsque l’application est ouverte ou active en
                arrière-plan.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-[13.5px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
                Évolutions futures
              </h2>
              <p>
                Une synchronisation en ligne optionnelle pourra être proposée dans une version
                ultérieure. Si vous choisissez de l’activer plus tard, ces conditions et la
                politique de confidentialité seront mises à jour en conséquence.
              </p>
            </section>
          </>
        )}

        <div className="pt-3 text-[11px] text-[#8E8E96] dark:text-[#71717A]">
          Dernière mise à jour : décembre 2026 · N Budget (Noir Budget)
        </div>
      </article>
    </div>
  );
}
