package com.patryk.sowon_list.store;

import java.util.List;

import org.springframework.data.repository.Repository;

interface StoreRepository extends Repository<Store, Long> {
    List<Store> findAllBySourceAndEnabledTrueOrderByNameAscSlugAsc(String source);
}
