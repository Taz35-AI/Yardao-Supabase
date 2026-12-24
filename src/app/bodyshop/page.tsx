// src/app/bodyshop/page.tsx
// ✅ PRESERVED: Every feature, function, hook call, prop, and component from original
// ✨ MOBILE: Stage filter tabs, card list with quick actions, bottom sheet detail, pipeline queue
// 🖥️ DESKTOP: Original layout fully preserved (kanban + side panel) via lg: breakpoints
// 🐛 FIX: Vehicle dropdown uses onMouseDown to prevent double-click selection bug
// 👥 NEW: Staff Activity button + modal wired into page header
// 🔧 NEW: Damage descriptions added at intake, estimated hours set by prep technician

'use client'

import { useState, useRef, useEffect } from 'react'
import {
  Plus,
  X,
  Car,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  StickyNote,
  Trash2,
  Users,
} from 'lucide-react'
import ProtectedRoute from '@/components/ProtectedRoute'
import { Navigation } from '@/components/Navigation'
import { useBodyshopJobs } from '@/hooks/useBodyshopJobs'
import { useMechanics } from '@/hooks/useMechanics'
import { JobDetailPanel } from '@/components/bodyshop/JobDetailPanel'
import { JobPhotos } from '@/components/bodyshop/JobPhotos'
import { VehicleDiagram } from '@/components/bodyshop/VehicleDiagram'
import { changeFleetDiagram, type Diagram, type DiagramChange } from '@/services/vehicleDiagramService'
import { BodyshopKanban } from '@/components/bodyshop/BodyshopKanban'
import { vehicleService, userProfileService } from '@/lib/firestore'
import { useAuth } from '@/contexts/AuthContext'
import { toast } from 'sonner'
import { logger } from '@/lib/logger'
import { useT, useLang } from '@/lib/i18n'
import type { BodyshopJob, BodyshopStage, DamageItem, JobPhoto } from '@/types/bodyshop'
import { BODYSHOP_STAGES, MAX_JOB_PHOTOS } from '@/types/bodyshop'
import type { Vehicle } from '@/types'
import { StaffActivityModal } from '@/components/bodyshop/StaffActivityModal'
import { StageMoveDialog, type StageMoveResult } from '@/components/bodyshop/StageMoveDialog'
import {
  Avatar, BTN_PRIMARY, BTN_QUIET, FOCUS, ICON_BTN, ICON_BTN_DANGER, INK, INPUT, LABEL, LINE, MUTED,
  PhotoCount, Plate, STAGE_TINT, StageBar, StageChip, formatHours, stageVar, vehicleName,
} from '@/components/bodyshop/ui'

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

// Stage order and colours come from @/types/bodyshop (one list for the whole app).
const STAGES_ORDER: BodyshopStage[] = BODYSHOP_STAGES

function getNextStage(stage: BodyshopStage): BodyshopStage | null {
  const idx = STAGES_ORDER.indexOf(stage)
  return idx < STAGES_ORDER.length - 1 ? STAGES_ORDER[idx + 1] : null
}

function getPrevStage(stage: BodyshopStage): BodyshopStage | null {
  const idx = STAGES_ORDER.indexOf(stage)
  return idx > 0 ? STAGES_ORDER[idx - 1] : null
}

// ─── Comprehensive bodyshop damage options ────────────────────────────────────

const DAMAGE_OPTIONS = [
  // Front end
  'Front bumper dent',
  'Front bumper scuff',
  'Front bumper crack',
  'Front bumper respray',
  'Front bumper replacement',
  'Bonnet dent',
  'Bonnet scratch',
  'Bonnet respray',
  'Bonnet replacement',
  'Front grille damage',
  'Headlight lens crack',
  'Headlight unit replacement',
  'Front fog light damage',
  // NSF — Near Side Front (passenger front, UK)
  'NSF wing dent',
  'NSF wing scratch',
  'NSF wing respray',
  'NSF wing replacement',
  'NSF door dent',
  'NSF door scratch',
  'NSF door respray',
  'NSF door replacement',
  'NSF door glass',
  'NSF sill dent',
  'NSF sill scuff',
  'NSF sill respray',
  'NSF mirror damage',
  'NSF mirror glass',
  'NSF mirror replacement',
  'NSF wheel arch damage',
  'NSF tyre sidewall damage',
  // OSF — Off Side Front (driver front, UK)
  'OSF wing dent',
  'OSF wing scratch',
  'OSF wing respray',
  'OSF wing replacement',
  'OSF door dent',
  'OSF door scratch',
  'OSF door respray',
  'OSF door replacement',
  'OSF door glass',
  'OSF sill dent',
  'OSF sill scuff',
  'OSF sill respray',
  'OSF mirror damage',
  'OSF mirror glass',
  'OSF mirror replacement',
  'OSF wheel arch damage',
  'OSF tyre sidewall damage',
  // NSR — Near Side Rear (passenger rear, UK)
  'NSR door dent',
  'NSR door scratch',
  'NSR door respray',
  'NSR door replacement',
  'NSR door glass',
  'NSR quarter panel dent',
  'NSR quarter panel scratch',
  'NSR quarter panel respray',
  'NSR sill dent',
  'NSR sill scuff',
  'NSR sill respray',
  'NSR wheel arch damage',
  'NSR tyre sidewall damage',
  // OSR — Off Side Rear (driver rear, UK)
  'OSR door dent',
  'OSR door scratch',
  'OSR door respray',
  'OSR door replacement',
  'OSR door glass',
  'OSR quarter panel dent',
  'OSR quarter panel scratch',
  'OSR quarter panel respray',
  'OSR sill dent',
  'OSR sill scuff',
  'OSR sill respray',
  'OSR wheel arch damage',
  'OSR tyre sidewall damage',
  // Rear end
  'Rear bumper dent',
  'Rear bumper scuff',
  'Rear bumper crack',
  'Rear bumper respray',
  'Rear bumper replacement',
  'Boot dent',
  'Boot scratch',
  'Boot respray',
  'Boot lid replacement',
  'Tailgate dent',
  'Tailgate scratch',
  'Tailgate respray',
  'Tailgate replacement',
  'Rear light cluster crack',
  'Rear light unit replacement',
  'Rear fog light damage',
  'Numberplate light damage',
  // Roof
  'Roof dent',
  'Roof scratch',
  'Roof respray',
  'Roof lining damage',
  'Panoramic roof crack',
  'Sunroof damage',
  // Underbody / Structural
  'Sill replacement NSF',
  'Sill replacement OSF',
  'Sill replacement NSR',
  'Sill replacement OSR',
  'Chassis damage',
  'Subframe damage',
  'Undertray damage',
  // Glass
  'Windscreen chip repair',
  'Windscreen replacement',
  'Rear screen replacement',
  'Side window replacement NSF',
  'Side window replacement OSF',
  'Side window replacement NSR',
  'Side window replacement OSR',
  // Wheels & Tyres
  'Alloy wheel refurb NSF',
  'Alloy wheel refurb OSF',
  'Alloy wheel refurb NSR',
  'Alloy wheel refurb OSR',
  'Tyre replacement NSF',
  'Tyre replacement OSF',
  'Tyre replacement NSR',
  'Tyre replacement OSR',
  // Interior
  'Interior trim damage',
  'Dashboard crack',
  'Seat damage',
  'Headlining stain',
  'Carpet damage',
  // General
  'PDR (Paintless Dent Repair)',
  'Full respray',
  'Stone chip repair',
  'Keying damage',
  'Hail damage',
  'Flood damage assessment',
  'Accident damage assessment',
  'Custom / other',
]

const DAMAGE_OPTIONS_RO = [
  // Partea frontală
  'Adâncitură bară față',
  'Zgârietură bară față',
  'Fisură bară față',
  'Revopsire bară față',
  'Înlocuire bară față',
  'Adâncitură capotă',
  'Zgârietură capotă',
  'Revopsire capotă',
  'Înlocuire capotă',
  'Deteriorare grilă față',
  'Fisură geam far',
  'Înlocuire ansamblu far',
  'Deteriorare proiector ceață față',
  // NSF — partea pasagerului față
  'Adâncitură aripă NSF',
  'Zgârietură aripă NSF',
  'Revopsire aripă NSF',
  'Înlocuire aripă NSF',
  'Adâncitură ușă NSF',
  'Zgârietură ușă NSF',
  'Revopsire ușă NSF',
  'Înlocuire ușă NSF',
  'Geam ușă NSF',
  'Adâncitură prag NSF',
  'Zgârietură prag NSF',
  'Revopsire prag NSF',
  'Deteriorare oglindă NSF',
  'Geam oglindă NSF',
  'Înlocuire oglindă NSF',
  'Deteriorare arc roată NSF',
  'Deteriorare flanc anvelopă NSF',
  // OSF — partea șoferului față
  'Adâncitură aripă OSF',
  'Zgârietură aripă OSF',
  'Revopsire aripă OSF',
  'Înlocuire aripă OSF',
  'Adâncitură ușă OSF',
  'Zgârietură ușă OSF',
  'Revopsire ușă OSF',
  'Înlocuire ușă OSF',
  'Geam ușă OSF',
  'Adâncitură prag OSF',
  'Zgârietură prag OSF',
  'Revopsire prag OSF',
  'Deteriorare oglindă OSF',
  'Geam oglindă OSF',
  'Înlocuire oglindă OSF',
  'Deteriorare arc roată OSF',
  'Deteriorare flanc anvelopă OSF',
  // NSR — partea pasagerului spate
  'Adâncitură ușă NSR',
  'Zgârietură ușă NSR',
  'Revopsire ușă NSR',
  'Înlocuire ușă NSR',
  'Geam ușă NSR',
  'Adâncitură aripă spate NSR',
  'Zgârietură aripă spate NSR',
  'Revopsire aripă spate NSR',
  'Adâncitură prag NSR',
  'Zgârietură prag NSR',
  'Revopsire prag NSR',
  'Deteriorare arc roată NSR',
  'Deteriorare flanc anvelopă NSR',
  // OSR — partea șoferului spate
  'Adâncitură ușă OSR',
  'Zgârietură ușă OSR',
  'Revopsire ușă OSR',
  'Înlocuire ușă OSR',
  'Geam ușă OSR',
  'Adâncitură aripă spate OSR',
  'Zgârietură aripă spate OSR',
  'Revopsire aripă spate OSR',
  'Adâncitură prag OSR',
  'Zgârietură prag OSR',
  'Revopsire prag OSR',
  'Deteriorare arc roată OSR',
  'Deteriorare flanc anvelopă OSR',
  // Partea din spate
  'Adâncitură bară spate',
  'Zgârietură bară spate',
  'Fisură bară spate',
  'Revopsire bară spate',
  'Înlocuire bară spate',
  'Adâncitură portbagaj',
  'Zgârietură portbagaj',
  'Revopsire portbagaj',
  'Înlocuire capac portbagaj',
  'Adâncitură hayon',
  'Zgârietură hayon',
  'Revopsire hayon',
  'Înlocuire hayon',
  'Fisură bloc stop spate',
  'Înlocuire ansamblu stop spate',
  'Deteriorare proiector ceață spate',
  'Deteriorare lampă plăcuță înmatriculare',
  // Plafon
  'Adâncitură plafon',
  'Zgârietură plafon',
  'Revopsire plafon',
  'Deteriorare căptușeală plafon',
  'Fisură plafon panoramic',
  'Deteriorare trapă',
  // Caroserie inferioară / Structural
  'Înlocuire prag NSF',
  'Înlocuire prag OSF',
  'Înlocuire prag NSR',
  'Înlocuire prag OSR',
  'Deteriorare șasiu',
  'Deteriorare cadru auxiliar',
  'Deteriorare scut motor',
  // Geamuri
  'Reparație ciobitură parbriz',
  'Înlocuire parbriz',
  'Înlocuire lunetă spate',
  'Înlocuire geam lateral NSF',
  'Înlocuire geam lateral OSF',
  'Înlocuire geam lateral NSR',
  'Înlocuire geam lateral OSR',
  // Jante și anvelope
  'Recondiționare jantă aliaj NSF',
  'Recondiționare jantă aliaj OSF',
  'Recondiționare jantă aliaj NSR',
  'Recondiționare jantă aliaj OSR',
  'Înlocuire anvelopă NSF',
  'Înlocuire anvelopă OSF',
  'Înlocuire anvelopă NSR',
  'Înlocuire anvelopă OSR',
  // Interior
  'Deteriorare ornament interior',
  'Fisură bord',
  'Deteriorare scaun',
  'Pată căptușeală plafon',
  'Deteriorare mochetă',
  // Generale
  'PDR (reparație adâncituri fără vopsire)',
  'Revopsire integrală',
  'Reparație ciobitură piatră',
  'Deteriorare prin zgâriere intenționată',
  'Deteriorare grindină',
  'Evaluare daune inundație',
  'Evaluare daune accident',
  'Personalizat / altele',
]

const DAMAGE_OPTIONS_BG = [
  // Предна част
  'Вдлъбнатина предна броня',
  'Ожулване предна броня',
  'Пукнатина предна броня',
  'Пребоядисване предна броня',
  'Смяна предна броня',
  'Вдлъбнатина преден капак',
  'Драскотина преден капак',
  'Пребоядисване преден капак',
  'Смяна преден капак',
  'Повреда предна решетка',
  'Пукнатина стъкло фар',
  'Смяна фар (комплект)',
  'Повреда преден халоген',
  // NSF — предна дясна (страна на пътника)
  'Вдлъбнатина калник NSF',
  'Драскотина калник NSF',
  'Пребоядисване калник NSF',
  'Смяна калник NSF',
  'Вдлъбнатина врата NSF',
  'Драскотина врата NSF',
  'Пребоядисване врата NSF',
  'Смяна врата NSF',
  'Стъкло врата NSF',
  'Вдлъбнатина праг NSF',
  'Ожулване праг NSF',
  'Пребоядисване праг NSF',
  'Повреда странично огледало NSF',
  'Стъкло странично огледало NSF',
  'Смяна странично огледало NSF',
  'Повреда калник на колелото NSF',
  'Повреда странична част на гумата NSF',
  // OSF — предна лява (страна на шофьора)
  'Вдлъбнатина калник OSF',
  'Драскотина калник OSF',
  'Пребоядисване калник OSF',
  'Смяна калник OSF',
  'Вдлъбнатина врата OSF',
  'Драскотина врата OSF',
  'Пребоядисване врата OSF',
  'Смяна врата OSF',
  'Стъкло врата OSF',
  'Вдлъбнатина праг OSF',
  'Ожулване праг OSF',
  'Пребоядисване праг OSF',
  'Повреда странично огледало OSF',
  'Стъкло странично огледало OSF',
  'Смяна странично огледало OSF',
  'Повреда калник на колелото OSF',
  'Повреда странична част на гумата OSF',
  // NSR — задна дясна (страна на пътника)
  'Вдлъбнатина врата NSR',
  'Драскотина врата NSR',
  'Пребоядисване врата NSR',
  'Смяна врата NSR',
  'Стъкло врата NSR',
  'Вдлъбнатина заден калник NSR',
  'Драскотина заден калник NSR',
  'Пребоядисване заден калник NSR',
  'Вдлъбнатина праг NSR',
  'Ожулване праг NSR',
  'Пребоядисване праг NSR',
  'Повреда калник на колелото NSR',
  'Повреда странична част на гумата NSR',
  // OSR — задна лява (страна на шофьора)
  'Вдлъбнатина врата OSR',
  'Драскотина врата OSR',
  'Пребоядисване врата OSR',
  'Смяна врата OSR',
  'Стъкло врата OSR',
  'Вдлъбнатина заден калник OSR',
  'Драскотина заден калник OSR',
  'Пребоядисване заден калник OSR',
  'Вдлъбнатина праг OSR',
  'Ожулване праг OSR',
  'Пребоядисване праг OSR',
  'Повреда калник на колелото OSR',
  'Повреда странична част на гумата OSR',
  // Задна част
  'Вдлъбнатина задна броня',
  'Ожулване задна броня',
  'Пукнатина задна броня',
  'Пребоядисване задна броня',
  'Смяна задна броня',
  'Вдлъбнатина заден капак (багажник)',
  'Драскотина заден капак (багажник)',
  'Пребоядисване заден капак (багажник)',
  'Смяна капак на багажника',
  'Вдлъбнатина заден капак',
  'Драскотина заден капак',
  'Пребоядисване заден капак',
  'Смяна заден капак',
  'Пукнатина заден стоп (блок)',
  'Смяна заден стоп (комплект)',
  'Повреда заден халоген за мъгла',
  'Повреда лампа регистрационна табела',
  // Таван
  'Вдлъбнатина таван',
  'Драскотина таван',
  'Пребоядисване таван',
  'Повреда тавана на купето (тапицерия)',
  'Пукнатина панорамен таван',
  'Повреда шибидах',
  // Долна част / Структурни
  'Смяна праг NSF',
  'Смяна праг OSF',
  'Смяна праг NSR',
  'Смяна праг OSR',
  'Повреда на шасито',
  'Повреда на спомагателната рама',
  'Повреда на кора под двигателя',
  // Стъкла
  'Ремонт на отчупване предно стъкло',
  'Смяна предно стъкло',
  'Смяна задно стъкло',
  'Смяна странично стъкло NSF',
  'Смяна странично стъкло OSF',
  'Смяна странично стъкло NSR',
  'Смяна странично стъкло OSR',
  // Джанти и гуми
  'Реставрация алуминиева джанта NSF',
  'Реставрация алуминиева джанта OSF',
  'Реставрация алуминиева джанта NSR',
  'Реставрация алуминиева джанта OSR',
  'Смяна гума NSF',
  'Смяна гума OSF',
  'Смяна гума NSR',
  'Смяна гума OSR',
  // Интериор
  'Повреда интериорна декорация',
  'Пукнатина табло',
  'Повреда седалка',
  'Петно по тавана на купето',
  'Повреда мокет',
  // Общи
  'PDR (изправяне на вдлъбнатини без боядисване)',
  'Цялостно пребоядисване',
  'Ремонт на удар от камък',
  'Повреда от надраскване (умишлено)',
  'Повреда от градушка',
  'Оценка на щети от наводнение',
  'Оценка на щети от ПТП',
  'Друго / по избор',
]

const DAMAGE_OPTIONS_PL = [
  // Przód
  'Wgniecenie zderzaka przedniego',
  'Otarcie zderzaka przedniego',
  'Pęknięcie zderzaka przedniego',
  'Lakierowanie zderzaka przedniego',
  'Wymiana zderzaka przedniego',
  'Wgniecenie maski',
  'Zarysowanie maski',
  'Lakierowanie maski',
  'Wymiana maski',
  'Uszkodzenie atrapy przedniej',
  'Pęknięcie klosza reflektora',
  'Wymiana reflektora (kompletny)',
  'Uszkodzenie przedniego światła przeciwmgłowego',
  // NSF — przód strona pasażera (UK)
  'Wgniecenie błotnika NSF',
  'Zarysowanie błotnika NSF',
  'Lakierowanie błotnika NSF',
  'Wymiana błotnika NSF',
  'Wgniecenie drzwi NSF',
  'Zarysowanie drzwi NSF',
  'Lakierowanie drzwi NSF',
  'Wymiana drzwi NSF',
  'Szyba drzwi NSF',
  'Wgniecenie progu NSF',
  'Otarcie progu NSF',
  'Lakierowanie progu NSF',
  'Uszkodzenie lusterka NSF',
  'Szkło lusterka NSF',
  'Wymiana lusterka NSF',
  'Uszkodzenie nadkola NSF',
  'Uszkodzenie boku opony NSF',
  // OSF — przód strona kierowcy (UK)
  'Wgniecenie błotnika OSF',
  'Zarysowanie błotnika OSF',
  'Lakierowanie błotnika OSF',
  'Wymiana błotnika OSF',
  'Wgniecenie drzwi OSF',
  'Zarysowanie drzwi OSF',
  'Lakierowanie drzwi OSF',
  'Wymiana drzwi OSF',
  'Szyba drzwi OSF',
  'Wgniecenie progu OSF',
  'Otarcie progu OSF',
  'Lakierowanie progu OSF',
  'Uszkodzenie lusterka OSF',
  'Szkło lusterka OSF',
  'Wymiana lusterka OSF',
  'Uszkodzenie nadkola OSF',
  'Uszkodzenie boku opony OSF',
  // NSR — tył strona pasażera (UK)
  'Wgniecenie drzwi NSR',
  'Zarysowanie drzwi NSR',
  'Lakierowanie drzwi NSR',
  'Wymiana drzwi NSR',
  'Szyba drzwi NSR',
  'Wgniecenie ćwiartki tylnej NSR',
  'Zarysowanie ćwiartki tylnej NSR',
  'Lakierowanie ćwiartki tylnej NSR',
  'Wgniecenie progu NSR',
  'Otarcie progu NSR',
  'Lakierowanie progu NSR',
  'Uszkodzenie nadkola NSR',
  'Uszkodzenie boku opony NSR',
  // OSR — tył strona kierowcy (UK)
  'Wgniecenie drzwi OSR',
  'Zarysowanie drzwi OSR',
  'Lakierowanie drzwi OSR',
  'Wymiana drzwi OSR',
  'Szyba drzwi OSR',
  'Wgniecenie ćwiartki tylnej OSR',
  'Zarysowanie ćwiartki tylnej OSR',
  'Lakierowanie ćwiartki tylnej OSR',
  'Wgniecenie progu OSR',
  'Otarcie progu OSR',
  'Lakierowanie progu OSR',
  'Uszkodzenie nadkola OSR',
  'Uszkodzenie boku opony OSR',
  // Tył
  'Wgniecenie zderzaka tylnego',
  'Otarcie zderzaka tylnego',
  'Pęknięcie zderzaka tylnego',
  'Lakierowanie zderzaka tylnego',
  'Wymiana zderzaka tylnego',
  'Wgniecenie klapy bagażnika',
  'Zarysowanie klapy bagażnika',
  'Lakierowanie klapy bagażnika',
  'Wymiana klapy bagażnika',
  'Wgniecenie tylnej klapy',
  'Zarysowanie tylnej klapy',
  'Lakierowanie tylnej klapy',
  'Wymiana tylnej klapy',
  'Pęknięcie lampy tylnej',
  'Wymiana lampy tylnej (kompletna)',
  'Uszkodzenie tylnego światła przeciwmgłowego',
  'Uszkodzenie oświetlenia tablicy rejestracyjnej',
  // Dach
  'Wgniecenie dachu',
  'Zarysowanie dachu',
  'Lakierowanie dachu',
  'Uszkodzenie podsufitki dachu',
  'Pęknięcie dachu panoramicznego',
  'Uszkodzenie szyberdachu',
  // Podwozie / Konstrukcja
  'Wymiana progu NSF',
  'Wymiana progu OSF',
  'Wymiana progu NSR',
  'Wymiana progu OSR',
  'Uszkodzenie ramy',
  'Uszkodzenie wózka pomocniczego',
  'Uszkodzenie osłony podwozia',
  // Szyby
  'Naprawa odprysku szyby czołowej',
  'Wymiana szyby czołowej',
  'Wymiana szyby tylnej',
  'Wymiana szyby bocznej NSF',
  'Wymiana szyby bocznej OSF',
  'Wymiana szyby bocznej NSR',
  'Wymiana szyby bocznej OSR',
  // Koła i opony
  'Renowacja felgi aluminiowej NSF',
  'Renowacja felgi aluminiowej OSF',
  'Renowacja felgi aluminiowej NSR',
  'Renowacja felgi aluminiowej OSR',
  'Wymiana opony NSF',
  'Wymiana opony OSF',
  'Wymiana opony NSR',
  'Wymiana opony OSR',
  // Wnętrze
  'Uszkodzenie tapicerki wnętrza',
  'Pęknięcie deski rozdzielczej',
  'Uszkodzenie fotela',
  'Plama na podsufitce',
  'Uszkodzenie wykładziny',
  // Ogólne
  'PDR (naprawa wgnieceń bez lakierowania)',
  'Pełne lakierowanie',
  'Naprawa odprysku od kamienia',
  'Uszkodzenie przez zarysowanie kluczem',
  'Uszkodzenie gradowe',
  'Ocena uszkodzeń powodziowych',
  'Ocena uszkodzeń powypadkowych',
  'Inne / niestandardowe',
]

// ─── Delete Confirmation Modal (PRESERVED) ────────────────────────────────────

function DeleteConfirmModal({
  job,
  onConfirm,
  onCancel,
}: {
  job: BodyshopJob
  onConfirm: () => void
  onCancel: () => void
}) {
  const t = useT()
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50" onClick={onCancel}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-job-title"
        onClick={e => e.stopPropagation()}
        className={`w-full max-w-sm rounded-xl border bg-white p-5 shadow-[0_16px_40px_-8px_rgba(1,38,25,0.35)] dark:bg-gray-800 ${LINE}`}
      >
        <h3 id="delete-job-title" className={`text-base font-semibold ${INK}`}>{t('bodyshop.page.deleteJobTitle')}</h3>
        <div className="mt-3"><Plate reg={job.vehicleRegistration} /></div>
        <p className={`mt-3 text-sm ${MUTED}`}>{t('bodyshop.page.deleteJobBody')}</p>
        <div className="mt-5 flex gap-2.5">
          <button onClick={onCancel} className={`flex-1 ${BTN_QUIET}`}>{t('bodyshop.common.cancel')}</button>
          <button
            onClick={onConfirm}
            className={`h-10 flex-1 rounded-xl bg-red-600 text-sm font-semibold text-white transition-colors hover:bg-red-700 ${FOCUS}`}
          >
            {t('bodyshop.common.delete')}
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Completed Job Card (PRESERVED) ───────────────────────────────────────────

function CompletedJobCard({
  job,
  onClick,
  onDelete,
}: {
  job: BodyshopJob
  onClick: () => void
  onDelete: () => void
}) {
  const t = useT()
  return (
    <div className="flex items-center gap-1 pr-2 hover:bg-[#f3f7f5] dark:hover:bg-gray-700/50">
      <button onClick={onClick} className={`flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-left ${FOCUS}`}>
        <span className="w-28 flex-shrink-0"><Plate reg={job.vehicleRegistration} /></span>
        <span className={`min-w-0 flex-1 truncate text-sm ${INK}`}>{vehicleName(job)}</span>
        <span className={`w-full text-[13px] sm:w-auto ${MUTED}`}>
          {t('bodyshop.page.completedSummary', { date: job.completedAt ? formatDate(job.completedAt) : '—', hours: formatHours(job.totalHours) })}
        </span>
      </button>
      <button onClick={onDelete} aria-label={t('bodyshop.common.delete')} className={ICON_BTN_DANGER}>
        <Trash2 className="h-4 w-4" />
      </button>
    </div>
  )
}

// ─── New Job Form ─────────────────────────────────────────────────────────────
// 🔧 NEW: includes damage intake with searchable dropdown + free-text per line

function NewJobForm({
  onSubmit,
  onCancel,
  loading,
  organizationId,
}: {
  // 👤 Optional `assignedMechanic` — captured at creation time when an
  // admin already knows who'll do the work. Backward compatible: existing
  // callers that don't read it just ignore the parameter.
  onSubmit: (reg: string, make?: string, model?: string, vehicleId?: string, damages?: DamageItem[], assignedMechanic?: { id: string; name: string } | null, extras?: { photos: JobPhoto[]; diagram: Diagram }) => void
  onCancel: () => void
  loading: boolean
  organizationId: string | null
}) {
  const t = useT()
  const { lang } = useLang()
  const { mechanics } = useMechanics()
  const [assignedMechanicId, setAssignedMechanicId] = useState<string>('')
  const [reg, setReg] = useState('')
  const [searchResults, setSearchResults] = useState<Vehicle[]>([])
  const [showDropdown, setShowDropdown] = useState(false)
  const [selectedVehicle, setSelectedVehicle] = useState<Vehicle | null>(null)
  const [searching, setSearching] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const skipNextSearch = useRef(false)

  // ── Damage state ────────────────────────────────────────────────────────────
  const [damages, setDamages] = useState<DamageItem[]>([])
  const [damageInput, setDamageInput] = useState('')
  const [showDamageDropdown, setShowDamageDropdown] = useState(false)
  const damageInputRef = useRef<HTMLInputElement>(null)

  // Photos upload as soon as they are picked; Add waits until they are done.
  const [photos, setPhotos] = useState<JobPhoto[]>([])
  const [uploading, setUploading] = useState(false)

  // A fleet vehicle brings its own diagram; this one is for any other vehicle.
  const [diagram, setDiagram] = useState<Diagram>({ type: null, pins: [] })
  const plain = (r: string) => r.toUpperCase().replace(/\s+/g, '')
  const fleetVehicle = selectedVehicle ?? searchResults.find(v => plain(v.registration) === plain(reg)) ?? null

  const damageOptions = lang === 'ro' ? DAMAGE_OPTIONS_RO : lang === 'bg' ? DAMAGE_OPTIONS_BG : lang === 'pl' ? DAMAGE_OPTIONS_PL : DAMAGE_OPTIONS
  const filteredDamageOptions = damageOptions.filter(opt =>
    opt.toLowerCase().includes(damageInput.toLowerCase())
  )

  const addDamage = (description: string) => {
    const trimmed = description.trim()
    if (!trimmed) return
    setDamages(prev => [...prev, { id: `dmg_${Date.now()}_${Math.random()}`, description: trimmed }])
    setDamageInput('')
    setShowDamageDropdown(false)
    // Keep focus so user can add another damage quickly
    setTimeout(() => damageInputRef.current?.focus(), 0)
  }

  const removeDamage = (id: string) => {
    setDamages(prev => prev.filter(d => d.id !== id))
  }

  // ── Vehicle search (PRESERVED + onMouseDown fix) ────────────────────────────

  useEffect(() => {
    const searchVehicles = async () => {
      if (skipNextSearch.current) {
        skipNextSearch.current = false
        return
      }
      if (!organizationId || reg.length < 2) {
        setSearchResults([])
        setShowDropdown(false)
        return
      }
      setSearching(true)
      try {
        const allVehicles = await vehicleService.getVehicles(organizationId)
        const term = reg.toLowerCase().trim()
        const matches = allVehicles
          .filter(v => {
            const registration = v.registration?.toLowerCase() || ''
            const make = v.make?.toLowerCase() || ''
            const model = v.model?.toLowerCase() || ''
            return registration.includes(term) || make.includes(term) || model.includes(term)
          })
          .slice(0, 6)
        setSearchResults(matches)
        setShowDropdown(matches.length > 0)
      } catch (error) {
        console.error('Error searching vehicles:', error)
        setSearchResults([])
      } finally {
        setSearching(false)
      }
    }
    const debounce = setTimeout(searchVehicles, 200)
    return () => clearTimeout(debounce)
  }, [reg, organizationId])

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShowDropdown(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const handleSelectVehicle = (vehicle: Vehicle, e: React.MouseEvent) => {
    e.preventDefault()
    skipNextSearch.current = true
    setReg(vehicle.registration)
    setSelectedVehicle(vehicle)
    setShowDropdown(false)
    setSearchResults([])
  }

  const handleSubmit = () => {
    const cleaned = reg.toUpperCase().replace(/\s+/g, '').trim()
    if (!cleaned || loading || uploading) return
    // A description typed in the damage box but not yet added with "+" / Enter
    // still belongs to this job — without this it was silently dropped.
    const pending = damageInput.trim()
    const allDamages: DamageItem[] = pending
      ? [...damages, { id: `dmg_${Date.now()}_${Math.random()}`, description: pending }]
      : damages
    const mechPicked = assignedMechanicId
      ? mechanics.find(m => m.uid === assignedMechanicId)
      : null
    const mechParam = mechPicked
      ? { id: mechPicked.uid, name: mechPicked.displayName || mechPicked.email || 'Unknown' }
      : null
    if (
      selectedVehicle &&
      selectedVehicle.registration.toUpperCase().replace(/\s+/g, '') === cleaned
    ) {
      onSubmit(reg, selectedVehicle?.make, selectedVehicle?.model, selectedVehicle?.id, allDamages, mechParam, { photos, diagram })
    } else {
      onSubmit(cleaned, undefined, undefined, undefined, allDamages, mechParam, { photos, diagram })
    }
  }

  const handleRegChange = (value: string) => {
    setReg(value.toUpperCase())
    if (
      selectedVehicle &&
      value.toUpperCase().replace(/\s+/g, '') !==
        selectedVehicle.registration.toUpperCase().replace(/\s+/g, '')
    ) {
      setSelectedVehicle(null)
    }
  }

  return (
    <div className={`rounded-2xl border bg-white dark:bg-gray-800 ${LINE}`}>
      <div className="flex items-center justify-between py-3 pl-5 pr-3">
        <h2 className={`text-base font-semibold ${INK}`}>{t('bodyshop.page.newJob')}</h2>
        <button onClick={onCancel} aria-label={t('bodyshop.common.cancel')} className={ICON_BTN}>
          <X className="h-[18px] w-[18px]" />
        </button>
      </div>

      <div className={`grid gap-5 border-t px-5 py-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-8 ${LINE}`}>
        <div className="space-y-5">
          {/* ── Registration search: a plate you type into ── */}
          <div className="relative" ref={dropdownRef}>
            <input
              ref={inputRef}
              autoFocus
              aria-label={t('bodyshop.page.searchReg')}
              placeholder={t('bodyshop.page.searchReg')}
              value={reg}
              onChange={e => handleRegChange(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') { setShowDropdown(false); handleSubmit() }
                if (e.key === 'Escape') setShowDropdown(false)
              }}
              onFocus={() => {
                if (searchResults.length > 0 && reg.length >= 2) setShowDropdown(true)
              }}
              className={`h-12 w-full rounded-lg border-2 border-[#012619] px-3 font-mono text-xl font-bold tracking-[0.06em] placeholder:font-sans placeholder:text-base placeholder:font-normal placeholder:tracking-normal focus:outline-none focus:ring-4 focus:ring-[#025940]/20 dark:border-[#72A68E] dark:focus:ring-[#72A68E]/25 ${
                reg
                  ? 'bg-[#f6d33c] text-[#1a1a1a]'
                  : 'bg-white text-[#012619] placeholder:text-[#5b6f65] dark:bg-gray-900 dark:text-white dark:placeholder:text-gray-400'
              }`}
            />
            {searching && (
              <div className="absolute right-3 top-1/2 -translate-y-1/2">
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-[#012619]/30 border-t-[#012619]" />
              </div>
            )}

            {/* onMouseDown with preventDefault so selection fires before blur closes dropdown */}
            {showDropdown && searchResults.length > 0 && (
              <div className={`absolute inset-x-0 z-20 mt-1.5 overflow-hidden rounded-xl border bg-white shadow-[0_12px_28px_-8px_rgba(1,38,25,0.3)] dark:bg-gray-800 ${LINE}`}>
                {searchResults.map((vehicle) => (
                  <button
                    key={vehicle.id}
                    onMouseDown={(e) => handleSelectVehicle(vehicle, e)}
                    className={`flex w-full items-center gap-3 border-b px-3 py-2.5 text-left last:border-b-0 hover:bg-[#f3f7f5] dark:hover:bg-gray-700 ${LINE}`}
                  >
                    <Plate reg={vehicle.registration} />
                    <span className={`min-w-0 truncate text-sm ${MUTED}`}>{vehicleName({ vehicleMake: vehicle.make, vehicleModel: vehicle.model })}</span>
                  </button>
                ))}
              </div>
            )}
            {selectedVehicle && (
              <p className={`mt-2 flex items-center gap-2 text-sm ${MUTED}`}>
                <Car className="h-4 w-4 flex-shrink-0" aria-hidden />
                <span>{t('bodyshop.page.fleetVehicle')} <span className={`font-semibold ${INK}`}>{selectedVehicle.make} {selectedVehicle.model}</span></span>
              </p>
            )}
          </div>

          {/* Mechanic: only when the org has at least one. Empty = unassigned. */}
          {mechanics.length > 0 && (
            <div>
              <label htmlFor="new-job-mechanic" className={LABEL}>
                {t('bodyshop.page.assignMechanic')} <span className="font-normal">{t('bodyshop.common.optional')}</span>
              </label>
              <select
                id="new-job-mechanic"
                value={assignedMechanicId}
                onChange={e => setAssignedMechanicId(e.target.value)}
                className={`h-11 w-full ${INPUT}`}
              >
                <option value="">{t('bodyshop.page.unassigned')}</option>
                {mechanics.map(m => (
                  <option key={m.uid} value={m.uid}>
                    {m.displayName || m.email}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* ── Damage intake ── */}
        <div>
          <div className="flex items-baseline justify-between">
            <label htmlFor="new-job-damage" className={LABEL}>{t('bodyshop.page.damageDescription')}</label>
            {damages.length > 0 && (
              <span className={`text-[13px] ${MUTED}`}>
                {t(damages.length === 1 ? 'bodyshop.page.itemCountOne' : 'bodyshop.page.itemCountMany', { count: damages.length })}
              </span>
            )}
          </div>

          {/* Type free text or pick from the searchable list */}
          <div className="flex gap-2">
            <div className="relative flex-1">
              <input
                id="new-job-damage"
                ref={damageInputRef}
                type="text"
                value={damageInput}
                onChange={e => {
                  setDamageInput(e.target.value)
                  setShowDamageDropdown(true)
                }}
                onFocus={() => setShowDamageDropdown(true)}
                onBlur={() => setTimeout(() => setShowDamageDropdown(false), 150)}
                onKeyDown={e => {
                  if (e.key === 'Enter') { e.preventDefault(); addDamage(damageInput) }
                  if (e.key === 'Escape') setShowDamageDropdown(false)
                }}
                placeholder={t('bodyshop.page.damagePlaceholder')}
                className={`h-11 w-full ${INPUT}`}
              />
              {showDamageDropdown && filteredDamageOptions.length > 0 && (
                <div className={`absolute inset-x-0 top-full z-30 mt-1.5 max-h-56 overflow-y-auto rounded-xl border bg-white shadow-[0_12px_28px_-8px_rgba(1,38,25,0.3)] dark:bg-gray-800 ${LINE}`}>
                  {filteredDamageOptions.map(opt => (
                    <button
                      key={opt}
                      type="button"
                      onMouseDown={() => addDamage(opt)}
                      className={`w-full border-b px-3 py-2.5 text-left text-sm last:border-0 hover:bg-[#f3f7f5] dark:hover:bg-gray-700 ${INK} ${LINE}`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => addDamage(damageInput)}
              disabled={!damageInput.trim()}
              aria-label={t('bodyshop.common.add')}
              className={`inline-flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-lg border border-[#c8d5ce] text-[#025940] transition-colors hover:bg-[#f3f7f5] disabled:opacity-40 dark:border-gray-600 dark:text-[#72A68E] dark:hover:bg-gray-700 ${FOCUS}`}
            >
              <Plus className="h-5 w-5" />
            </button>
          </div>

          {damages.length > 0 ? (
            <ul className={`mt-3 divide-y rounded-lg border divide-[#e8eeeb] dark:divide-gray-700 ${LINE}`}>
              {damages.map(d => (
                <li key={d.id} className="flex items-center gap-2 py-1 pl-3 pr-1">
                  <span className={`flex-1 text-[15px] leading-tight ${INK}`}>{d.description}</span>
                  <button type="button" onClick={() => removeDamage(d.id)} aria-label={t('bodyshop.common.delete')} className={ICON_BTN_DANGER}>
                    <X className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className={`mt-2 text-[13px] ${MUTED}`}>{t('bodyshop.page.damageHint')}</p>
          )}
        </div>

        <div>
          <span className={LABEL}>{t('bodyshop.diagram.title')} {t('bodyshop.common.optional')}</span>
          <VehicleDiagram
            orgId={organizationId}
            vehicle={fleetVehicle ? { vehicleId: fleetVehicle.id, registration: fleetVehicle.registration } : null}
            own={diagram}
            onChangeOwn={change => { setDiagram(change); return true }}
            damageLabels={damages.map(d => d.description)}
          />
        </div>

        <div>
          <div className="flex items-baseline justify-between">
            <span className={LABEL}>{t('bodyshop.photos.title')} {t('bodyshop.common.optional')}</span>
            {photos.length > 0 && <span className={`text-[13px] tabular-nums ${MUTED}`}>{photos.length} / {MAX_JOB_PHOTOS}</span>}
          </div>
          <JobPhotos
            photos={photos}
            orgId={organizationId}
            onAdd={added => { setPhotos(prev => [...prev, ...added]); return true }}
            onRemove={photo => setPhotos(prev => prev.filter(p => p.id !== photo.id))}
            onBusyChange={setUploading}
          />
        </div>
      </div>

      <div className={`flex justify-end gap-2.5 border-t px-5 py-3.5 ${LINE}`}>
        <button onClick={onCancel} className={`flex-1 sm:flex-none ${BTN_QUIET}`}>{t('bodyshop.common.cancel')}</button>
        <button onClick={handleSubmit} disabled={!reg.trim() || loading || uploading} className={`flex-1 disabled:opacity-40 sm:min-w-32 sm:flex-none ${BTN_PRIMARY}`}>
          {uploading ? t('bodyshop.photos.uploading') : loading ? '…' : t('bodyshop.common.add')}
        </button>
      </div>
    </div>
  )
}

// ─── Mobile Stage Tabs ────────────────────────────────────────────────────────

function MobileStageTabs({
  activeTab,
  onTabChange,
  jobCounts,
}: {
  activeTab: 'all' | BodyshopStage
  onTabChange: (tab: 'all' | BodyshopStage) => void
  jobCounts: Record<string, number>
}) {
  const t = useT()
  const stageLabel = (s: string) => t(`bodyshop.stage.${s}`)
  const tabs: { key: 'all' | BodyshopStage }[] = [
    { key: 'all' },
    ...STAGES_ORDER.map(stage => ({ key: stage })),
  ]

  return (
    <div className={`sticky top-0 z-10 flex gap-1.5 overflow-x-auto border-b bg-[#f6f8f7] px-3.5 py-2.5 dark:bg-gray-900 ${LINE}`}>
      {tabs.map(({ key }) => {
        const active = activeTab === key
        const colours = !active
          ? 'bg-white text-[#4a5e54] dark:bg-gray-800 dark:text-gray-300'
          : key === 'all' ? 'bg-[#012619] text-white dark:bg-[#72A68E] dark:text-[#012619]' : 'bg-[var(--stage)] text-white'
        return (
          <button
            key={key}
            onClick={() => onTabChange(key)}
            aria-pressed={active}
            style={key === 'all' ? undefined : stageVar(key)}
            className={`flex h-10 flex-shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3 text-sm font-medium transition-colors ${colours} ${FOCUS}`}
          >
            {key === 'all' ? t('bodyshop.page.tabAll') : stageLabel(key)}
            <span className="font-bold tabular-nums">{jobCounts[key] || 0}</span>
          </button>
        )
      })}
    </div>
  )
}

// ─── Phone cards ──────────────────────────────────────────────────────────────

const PHONE_CARD = 'overflow-hidden rounded-xl border border-[#d5dfda] bg-white dark:border-gray-700 dark:bg-gray-800'

/** What needs doing and the latest note, shared by both phone cards. */
function CardDetails({ job }: { job: BodyshopJob }) {
  const damages = job.damages || []
  const notes = job.notes || []
  return (
    <>
      {damages.length > 0 && (
        <p className={`mt-1.5 line-clamp-2 text-sm leading-snug ${INK}`}>{damages.map(d => d.description).join(', ')}</p>
      )}
      <PhotoCount job={job} />
      {notes.length > 0 && (
        <p className="mt-2 flex items-start gap-1.5 rounded-md bg-[#fbf3d3] px-2 py-1.5 text-[13px] leading-snug text-[#4d400f] dark:bg-[#3a3214] dark:text-[#f1e3ab]">
          <StickyNote className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" aria-hidden />
          <span className="line-clamp-2 break-words">{notes[notes.length - 1].text}</span>
        </p>
      )}
    </>
  )
}

// ─── Mobile Pipeline Card (Queued — no hours, clean) ──────────────────────────

function MobilePipelineCard({
  job,
  position,
  onJobClick,
  onMoveToPrep,
}: {
  job: BodyshopJob
  position: number
  onJobClick: () => void
  onMoveToPrep: () => void
}) {
  const t = useT()
  return (
    <div className={`flex ${PHONE_CARD}`}>
      <button onClick={onJobClick} className={`flex min-w-0 flex-1 gap-3 p-3.5 text-left ${FOCUS}`}>
        <span className={`w-5 flex-shrink-0 text-center text-base font-bold leading-7 tabular-nums ${INK}`}>{position}</span>
        <span className="block min-w-0 flex-1">
          <Plate reg={job.vehicleRegistration} />
          <span className={`mt-1 block truncate text-sm ${MUTED}`}>{vehicleName(job)}</span>
          <CardDetails job={job} />
        </span>
      </button>
      <button
        onClick={onMoveToPrep}
        style={stageVar('prep')}
        className={`flex flex-shrink-0 items-center gap-1 px-3.5 text-sm font-semibold ${STAGE_TINT} ${FOCUS}`}
      >
        {t('bodyshop.stage.prep')}
        <ChevronRight className="h-4 w-4" aria-hidden />
      </button>
    </div>
  )
}

// ─── Mobile Job Card (Active stages: prep / paint / finishing) ─────────────────

function MobileJobCard({
  job,
  onJobClick,
  onMoveToStage,
  onComplete,
}: {
  job: BodyshopJob
  onJobClick: () => void
  onMoveToStage: (stage: BodyshopStage) => void
  onComplete: () => void
}) {
  const t = useT()
  const prev = getPrevStage(job.stage)
  const next = getNextStage(job.stage)
  const moveBtn = `flex h-11 flex-1 items-center justify-center gap-1 text-sm font-semibold ${FOCUS}`

  return (
    <div className={PHONE_CARD}>
      <button onClick={onJobClick} className={`block w-full p-3.5 text-left ${FOCUS}`}>
        <span className="flex items-center justify-between gap-2">
          <Plate reg={job.vehicleRegistration} />
          <StageChip stage={job.stage} />
        </span>
        <span className={`mt-1 block truncate text-sm ${MUTED}`}>{vehicleName(job)}</span>
        <CardDetails job={job} />
        <span className="mt-3 block"><StageBar job={job} /></span>
        <span className="mt-2 flex items-center justify-between gap-2">
          {job.assignedMechanicName ? (
            <span className={`flex min-w-0 items-center gap-1.5 text-sm ${INK}`}>
              <Avatar name={job.assignedMechanicName} />
              <span className="truncate">{job.assignedMechanicName}</span>
            </span>
          ) : <span />}
          <span className={`flex-shrink-0 text-sm font-bold tabular-nums ${INK}`}>{formatHours(job.totalHours)}</span>
        </span>
      </button>

      <div className={`flex divide-x border-t divide-[#dfe7e3] dark:divide-gray-700 ${LINE}`}>
        {prev && (
          <button onClick={() => onMoveToStage(prev)} className={`${moveBtn} ${MUTED}`}>
            <ChevronLeft className="h-4 w-4" aria-hidden />
            {t(`bodyshop.stage.${prev}`)}
          </button>
        )}
        {next ? (
          <button onClick={() => onMoveToStage(next)} style={stageVar(next)} className={`${moveBtn} ${STAGE_TINT}`}>
            {t(`bodyshop.stage.${next}`)}
            <ChevronRight className="h-4 w-4" aria-hidden />
          </button>
        ) : (
          <button onClick={onComplete} className={`${moveBtn} bg-[#025940] text-white`}>
            <CheckCircle2 className="h-4 w-4" aria-hidden />
            {t('bodyshop.page.complete')}
          </button>
        )}
      </div>
    </div>
  )
}

// ─── Mobile Job List ──────────────────────────────────────────────────────────

function MobileJobList({
  jobs,
  activeTab,
  onJobClick,
  onMoveToStage,
  onComplete,
}: {
  jobs: BodyshopJob[]
  activeTab: 'all' | BodyshopStage
  onJobClick: (job: BodyshopJob) => void
  onMoveToStage: (jobId: string, stage: BodyshopStage) => void
  onComplete: (jobId: string) => void
}) {
  const t = useT()
  const stageLabel = (s: string) => t(`bodyshop.stage.${s}`)
  const filteredJobs = activeTab === 'all' ? jobs : jobs.filter(j => j.stage === activeTab)

  const queuedJobs = filteredJobs
    .filter(j => j.stage === 'queued')
    .sort((a, b) => (a.priority || 999) - (b.priority || 999))
  const activeJobs = filteredJobs.filter(j => j.stage !== 'queued')

  if (filteredJobs.length === 0) {
    return (
      <p className={`px-6 py-16 text-center text-[15px] ${MUTED}`}>
        {activeTab === 'all' ? t('bodyshop.page.noActiveJobs') : t('bodyshop.page.noJobsInStage', { stage: stageLabel(activeTab) })}
      </p>
    )
  }

  return (
    <div className="px-3.5 py-3 space-y-2">
      {queuedJobs.length > 0 && (
        <div className="space-y-2">
          {activeTab === 'all' && (
            <h2 className={`px-1 text-[15px] font-semibold ${INK}`}>{t('bodyshop.page.pipelineWaiting')}</h2>
          )}
          {queuedJobs.map((job, idx) => (
            <MobilePipelineCard
              key={job.id}
              job={job}
              position={idx + 1}
              onJobClick={() => onJobClick(job)}
              onMoveToPrep={() => job.id && onMoveToStage(job.id, 'prep')}
            />
          ))}
        </div>
      )}

      {activeJobs.length > 0 && (
        <div className="space-y-2">
          {activeTab === 'all' && queuedJobs.length > 0 && (
            <h2 className={`px-1 pt-4 text-[15px] font-semibold ${INK}`}>{t('bodyshop.page.inProgress')}</h2>
          )}
          {activeJobs.map(job => (
            <MobileJobCard
              key={job.id}
              job={job}
              onJobClick={() => onJobClick(job)}
              onMoveToStage={(stage) => job.id && onMoveToStage(job.id, stage)}
              onComplete={() => job.id && onComplete(job.id)}
            />
          ))}
        </div>
      )}
    </div>
  )
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function BodyshopPage() {
  const t = useT()
  const { user } = useAuth()
  const {
    jobs,
    loadingJobs,
    organizationId,
    createJob,
    moveToStage,
    reorderQueue,
    deleteJob,
    setJobStatus,
    saveLog,
    deleteLog,
    loadLogs,
    updateJobDamages,
    saveDamageList,
    addJobNote,
    deleteJobNote,
    addJobPhotos,
    deleteJobPhoto,
    changeJobDiagram,
    assignJobMechanic,
  } = useBodyshopJobs()
  const { mechanics } = useMechanics()
  const { lang } = useLang()
  const damageOptions = lang === 'ro' ? DAMAGE_OPTIONS_RO : lang === 'bg' ? DAMAGE_OPTIONS_BG : lang === 'pl' ? DAMAGE_OPTIONS_PL : DAMAGE_OPTIONS

  const [showNewForm, setShowNewForm] = useState(false)
  const [creatingJob, setCreatingJob] = useState(false)
  // The open job is tracked by id and read from the live list, so the panel
  // always shows the current stage, damage list and notes (a copy taken at
  // click time went stale as soon as the job was moved or edited).
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null)
  const selectedJob = selectedJobId ? jobs.find(j => j.id === selectedJobId) ?? null : null
  const setSelectedJob = (job: BodyshopJob | null) => setSelectedJobId(job?.id ?? null)
  const [jobToDelete, setJobToDelete] = useState<BodyshopJob | null>(null)
  const [showCompleted, setShowCompleted] = useState(false)
  const [localOrgId, setLocalOrgId] = useState<string | null>(organizationId)
  const [mobileStageTab, setMobileStageTab] = useState<'all' | BodyshopStage>('all')
  const [showStaffActivity, setShowStaffActivity] = useState(false)
  // A forward move or a completion waiting for hours and the next mechanic.
  const [moveRequest, setMoveRequest] = useState<{ jobId: string; target: BodyshopStage | 'complete' } | null>(null)
  const moveJob = moveRequest ? jobs.find(j => j.id === moveRequest.jobId) ?? null : null

  useEffect(() => {
    if (organizationId) setLocalOrgId(organizationId)
  }, [organizationId])

  useEffect(() => {
    const loadOrg = async () => {
      if (!localOrgId && user?.uid) {
        const profile = await userProfileService.getProfile(user.uid)
        if (profile?.organizationId) {
          setLocalOrgId(profile.organizationId)
        }
      }
    }
    loadOrg()
  }, [user, localOrgId])

  const openJobs = jobs.filter(j => j.status === 'open')
  const completedJobs = jobs.filter(j => j.status === 'complete')

  const jobCounts: Record<string, number> = { all: openJobs.length }
  for (const stage of STAGES_ORDER) {
    jobCounts[stage] = openJobs.filter(j => j.stage === stage).length
  }

  const handleCreateJob = async (
    reg: string,
    make?: string,
    model?: string,
    vehicleId?: string,
    damages?: DamageItem[],
    assignedMechanic?: { id: string; name: string } | null,
    extras?: { photos: JobPhoto[]; diagram: Diagram },
  ) => {
    setCreatingJob(true)
    const job = await createJob(reg, make, model, vehicleId, damages, assignedMechanic, extras)
    setCreatingJob(false)
    if (job) {
      setShowNewForm(false)
      setSelectedJob(job)
    }
  }

  const handleDeleteJob = async () => {
    if (!jobToDelete?.id) return
    await deleteJob(jobToDelete.id)
    if (selectedJob?.id === jobToDelete.id) setSelectedJob(null)
    setJobToDelete(null)
  }

  const handleStatusChange = async (jobId: string, status: 'open' | 'complete') => {
    if (status === 'complete') { setMoveRequest({ jobId, target: 'complete' }); return }
    await setJobStatus(jobId, status)
  }

  // Every move, forward or back, asks for hours and who takes the next stage.
  const requestMove = (jobId: string, stage: BodyshopStage) => {
    const job = jobs.find(j => j.id === jobId)
    if (!job || job.stage === stage) return
    setMoveRequest({ jobId, target: stage })
  }

  const [diagramKey, setDiagramKey] = useState(0)
  const removeFixedMarks = async (jobId: string, { vehicleId, ids }: NonNullable<StageMoveResult['fixedMarks']>) => {
    const change: DiagramChange = d => ({ ...d, pins: d.pins.filter(p => !ids.includes(p.id)) })
    if (!vehicleId) { await changeJobDiagram(jobId, change); return }
    if (!localOrgId || !user) return
    try {
      await changeFleetDiagram(localOrgId, vehicleId, change, { id: user.uid, name: user.displayName || user.email || 'Unknown' })
      setDiagramKey(k => k + 1)
    } catch (err) {
      logger.error('Bodyshop: removing the fixed marks failed', err)
      toast.error(t('bodyshop.fixed.saveFail'))
    }
  }

  const confirmMove = async (result: StageMoveResult) => {
    if (!moveRequest || !moveJob?.id) return
    const id = moveJob.id
    if (result.hours) {
      const d = new Date()
      const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      const saved = await saveLog(id, today, result.hours.hours, '', [], result.hours.mechanic)
      if (!saved) return
    }
    if (moveRequest.target === 'complete') {
      if (!(await setJobStatus(id, 'complete'))) return
      if (result.fixedMarks) await removeFixedMarks(id, result.fixedMarks)
    } else {
      if (result.nextMechanic !== undefined) await assignJobMechanic(id, result.nextMechanic)
      await moveToStage(id, moveRequest.target)
    }
    setMoveRequest(null)
  }

  // selectedJob is read from `jobs`, so a damage save shows up on its own.
  const handleUpdateDamages = (jobId: string, damages: DamageItem[]) =>
    updateJobDamages(jobId, damages)

  return (
    <ProtectedRoute>
      <div className="min-h-screen bg-[#f6f8f7] dark:bg-gray-950 overflow-x-hidden flex flex-col">
        <Navigation />

        <div className="flex flex-1">
          <div className={`flex-1 min-w-0 flex flex-col transition-all duration-300 ${
            selectedJob ? 'lg:pr-[420px]' : ''
          }`}>

            {/* Header */}
            <header className="flex items-center gap-3 px-4 pb-4 pt-5 sm:px-6">
              <div className="mr-auto min-w-0">
                <h1 className={`truncate text-xl font-bold leading-tight sm:text-2xl ${INK}`}>{t('bodyshop.page.title')}</h1>
                <p className={`text-sm ${MUTED}`}>
                  {t('bodyshop.page.headerCounts', { active: openJobs.length, complete: completedJobs.length })}
                </p>
              </div>
              {localOrgId && (
                <button
                  onClick={() => setShowStaffActivity(true)}
                  aria-label={t('bodyshop.page.staffActivity')}
                  className={`flex-shrink-0 bg-white dark:bg-gray-800 ${BTN_QUIET}`}
                >
                  <Users className="h-4 w-4" aria-hidden />
                  <span className="hidden sm:inline">{t('bodyshop.page.staffActivity')}</span>
                </button>
              )}
              <button onClick={() => setShowNewForm(v => !v)} aria-expanded={showNewForm} className={`flex-shrink-0 ${BTN_PRIMARY}`}>
                <Plus className="h-4 w-4" aria-hidden />
                <span className="hidden sm:inline">{t('bodyshop.page.newJob')}</span>
                <span className="sm:hidden">{t('bodyshop.page.newJobShort')}</span>
              </button>
            </header>

            {/* Mobile stage tabs */}
            <div className="lg:hidden">
              <MobileStageTabs
                activeTab={mobileStageTab}
                onTabChange={setMobileStageTab}
                jobCounts={jobCounts}
              />
            </div>

            {/* Content */}
            <div className="flex-1 overflow-auto">
              {showNewForm && (
                <div className="px-3.5 pb-1 pt-3.5 sm:px-6 lg:pb-5 lg:pt-0">
                  <NewJobForm
                    onSubmit={handleCreateJob}
                    onCancel={() => setShowNewForm(false)}
                    loading={creatingJob}
                    organizationId={localOrgId}
                  />
                </div>
              )}

              {loadingJobs ? (
                <div className="flex justify-center py-12">
                  <div className="w-7 h-7 border-2 border-[#025940]/30 border-t-[#025940] rounded-full animate-spin" />
                </div>
              ) : openJobs.length === 0 && !showNewForm ? (
                <div className="px-6 py-20 text-center">
                  <p className={`text-base font-semibold ${INK}`}>{t('bodyshop.page.noActiveJobs')}</p>
                  <button onClick={() => setShowNewForm(true)} className={`mt-4 ${BTN_QUIET}`}>
                    {t('bodyshop.page.startNewJob')}
                  </button>
                </div>
              ) : (
                <>
                  {/* Mobile: card list with stage filtering */}
                  <div className="lg:hidden">
                    <MobileJobList
                      jobs={openJobs}
                      activeTab={mobileStageTab}
                      onJobClick={setSelectedJob}
                      onMoveToStage={requestMove}
                      onComplete={(jobId) => handleStatusChange(jobId, 'complete')}
                    />
                  </div>

                  {/* Desktop: Original Kanban (PRESERVED) */}
                  <div className="hidden px-6 pb-5 lg:block">
                    <BodyshopKanban
                      jobs={openJobs}
                      selectedJobId={selectedJobId}
                      onMoveToStage={requestMove}
                      onReorderQueue={reorderQueue}
                      onJobClick={setSelectedJob}
                      onJobDelete={setJobToDelete}
                    />
                  </div>
                </>
              )}

              {/* Completed Jobs Section (PRESERVED) */}
              {completedJobs.length > 0 && (
                <section className="px-3.5 pb-8 pt-2 sm:px-6">
                  <button
                    onClick={() => setShowCompleted(v => !v)}
                    aria-expanded={showCompleted}
                    className={`flex h-11 items-center gap-2 rounded-lg text-[15px] font-semibold ${INK} ${FOCUS}`}
                  >
                    <ChevronDown className={`h-4 w-4 transition-transform ${showCompleted ? '' : '-rotate-90'}`} aria-hidden />
                    {t('bodyshop.page.completedJobs', { count: completedJobs.length })}
                  </button>
                  {showCompleted && (
                    <div className={`mt-1 divide-y overflow-hidden rounded-xl border bg-white divide-[#e8eeeb] dark:divide-gray-700 dark:bg-gray-800 ${LINE}`}>
                      {completedJobs.map(job => (
                        <CompletedJobCard
                          key={job.id}
                          job={job}
                          onClick={() => setSelectedJob(job)}
                          onDelete={() => setJobToDelete(job)}
                        />
                      ))}
                    </div>
                  )}
                </section>
              )}
            </div>
          </div>

          {/* Detail panel */}
          {selectedJob && (
            <>
              {/* Mobile: bottom sheet — 80vh to accommodate damage panel */}
              <div className="lg:hidden">
                <div
                  className="fixed inset-0 bg-black/50 z-40"
                  onClick={() => setSelectedJob(null)}
                />
                <div className="fixed inset-x-0 bottom-0 z-50 flex max-h-[88vh] flex-col overflow-hidden rounded-t-2xl bg-[#012619]">
                  <div className="flex justify-center py-2 flex-shrink-0">
                    <div className="w-9 h-1 rounded-full bg-white/20" />
                  </div>
                  <div className="flex min-h-0 flex-1 flex-col">
                    <JobDetailPanel
                      key={selectedJob.id}
                      job={selectedJob}
                      onClose={() => setSelectedJob(null)}
                      onStatusChange={handleStatusChange}
                      onSaveLog={saveLog}
                      onDeleteLog={deleteLog}
                      loadLogs={loadLogs}
                      onUpdateDamages={handleUpdateDamages}
                      onSaveDamageList={saveDamageList}
                      damageOptions={damageOptions}
                      onAddNote={addJobNote}
                      onDeleteNote={deleteJobNote}
                diagramKey={diagramKey}
                onChangeDiagram={changeJobDiagram}
                onAddPhotos={addJobPhotos}
                onDeletePhoto={deleteJobPhoto}
                      onAssignMechanic={assignJobMechanic}
                    />
                  </div>
                </div>
              </div>

              {/* Desktop: side panel (PRESERVED) */}
              <div className={`hidden lg:flex fixed inset-y-0 right-0 w-[420px] z-30 flex-col border-l bg-white dark:bg-gray-900 ${LINE}`}>
                <JobDetailPanel
                  key={selectedJob.id}
                  job={selectedJob}
                  onClose={() => setSelectedJob(null)}
                  onStatusChange={handleStatusChange}
                  onSaveLog={saveLog}
                  onDeleteLog={deleteLog}
                  loadLogs={loadLogs}
                  onUpdateDamages={handleUpdateDamages}
                  onSaveDamageList={saveDamageList}
                  damageOptions={damageOptions}
                  onAddNote={addJobNote}
                  onDeleteNote={deleteJobNote}
                diagramKey={diagramKey}
                onChangeDiagram={changeJobDiagram}
                onAddPhotos={addJobPhotos}
                onDeletePhoto={deleteJobPhoto}
                  onAssignMechanic={assignJobMechanic}
                />
              </div>
            </>
          )}
        </div>

        {/* Delete confirmation modal (PRESERVED) */}
        {jobToDelete && (
          <DeleteConfirmModal
            job={jobToDelete}
            onConfirm={handleDeleteJob}
            onCancel={() => setJobToDelete(null)}
          />
        )}

        {moveRequest && moveJob && (
          <StageMoveDialog
            key={`${moveRequest.jobId}-${moveRequest.target}`}
            job={moveJob}
            target={moveRequest.target}
            loadLogs={loadLogs}
            onConfirm={confirmMove}
            onClose={() => setMoveRequest(null)}
          />
        )}

        {/* Staff Activity Modal */}
        {showStaffActivity && localOrgId && (
          <StaffActivityModal
            organizationId={localOrgId}
            onClose={() => setShowStaffActivity(false)}
          />
        )}
      </div>
    </ProtectedRoute>
  )
}